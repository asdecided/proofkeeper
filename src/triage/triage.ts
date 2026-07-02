/**
 * Regression triage — adjudicate a failing verifying test against its
 * requirement (roadmap: regression-triage, slice 1).
 *
 * When a committed `## Verified By` test fails, the interesting question is
 * not "is it red" but "*which thing broke*": the test (the UI changed, the
 * requirement still holds) or the product (the requirement's outcomes can no
 * longer be driven). Proofkeeper can answer because the requirement is ground
 * truth: re-drive the capability with the requirement-derived goal and let
 * the outcome adjudicate.
 *
 * The verdict is deliberately conservative: `stale_test` and
 * `product_regression` are only issued on clear evidence; anything muddied by
 * infrastructure (model outage, runner errors, an unstable fresh spec) is
 * `inconclusive` — never a guess. Slice 2 turns a stale-test verdict into a
 * repair PR through the existing human-reviewed write-back path.
 */

import type { Graph } from "../coverage/graph.js";
import type { CapabilityCoverage } from "../coverage/model.js";
import { selectCapability, defaultGoal } from "../qa/run-qa.js";
import { sessionAssertsOutcome } from "../compiler/actions.js";
import type { CandidateTest, Compiler } from "../compiler/types.js";
import { assessFidelity, type FidelityVerdict } from "../fidelity/gate.js";
import type { Runner, RunResult, RunTarget } from "../runner/types.js";
import type { DriveOptions, DriveResult } from "../agent/drive.js";
import type { LearningStore } from "../learning/store.js";

/** Raised for caller-fixable input problems (maps to CLI exit 2). */
export class TriageInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TriageInputError";
  }
}

/** The adjudication outcome for one failing verifying test. */
export type TriageVerdict =
  /** The old spec passes against this target now — nothing to triage. */
  | { kind: "not_reproducible" }
  /**
   * The capability still verifies: the re-drive finished, asserted the
   * requirement's outcomes, and its compiled spec is stable. The old spec is
   * out of date; `candidate` is the repair.
   */
  | { kind: "stale_test"; candidate: CandidateTest; fidelity: FidelityVerdict }
  /** The requirement's outcomes could not be driven — the product broke. */
  | { kind: "product_regression"; reason: string }
  /** Infrastructure or instability prevented a confident verdict. */
  | { kind: "inconclusive"; reason: string };

export interface TriageDeps {
  /** Drive the product to re-record the capability (same seam as {@link QaDeps}). */
  drive(options: DriveOptions): Promise<DriveResult>;
  compiler: Compiler;
  runner: Runner;
  /** Optional: regression/inconclusive reasons feed the failure-learning store. */
  learning?: LearningStore;
}

export interface TriageOptions {
  /** Parsed `rac export --graph` output. */
  graph: Graph;
  /** The capability whose verifying test failed. */
  capabilityId: string;
  /**
   * The failing spec's path. Optional when the capability has exactly one
   * `verified_by` entry; required (and validated) when it has several.
   */
  spec?: string;
  /** Product entry point the re-drive navigates to first. */
  startUrl: string;
  /** Goal override; defaults to the requirement-derived {@link defaultGoal}. */
  goal?: string;
  /** Target the old spec and the fresh candidate run against. */
  target: RunTarget;
  /** Fidelity re-run count for the repair candidate. */
  n: number;
  maxSteps?: number;
  allowShell?: boolean;
  allowedHosts?: string[];
}

export interface TriageResult {
  capability: CapabilityCoverage;
  /** The verifying spec that was adjudicated. */
  oldSpec: string;
  /** The confirming run of the old spec (absent when the runner errored). */
  oldRun?: RunResult;
  verdict: TriageVerdict;
  /** The re-drive, when one ran. */
  drive?: DriveResult;
}

/**
 * Resolve which verifying spec to adjudicate: an explicit `spec` must be one
 * of the capability's verifiers; otherwise the capability must have exactly
 * one.
 *
 * @throws {TriageInputError} on no verifiers, an ambiguous choice, or a spec
 *   that does not verify this capability.
 */
export function resolveVerifier(capability: CapabilityCoverage, spec?: string): string {
  if (capability.verifiedBy.length === 0) {
    throw new TriageInputError(
      `capability '${capability.id}' has no verifying test to triage — run 'proofkeeper qa' to create one`,
    );
  }
  if (spec !== undefined) {
    if (!capability.verifiedBy.includes(spec)) {
      throw new TriageInputError(
        `'${spec}' does not verify '${capability.id}' — its verifiers are: ${capability.verifiedBy.join(", ")}`,
      );
    }
    return spec;
  }
  if (capability.verifiedBy.length > 1) {
    throw new TriageInputError(
      `capability '${capability.id}' has ${capability.verifiedBy.length} verifying tests — ` +
        `pass --spec to choose one of: ${capability.verifiedBy.join(", ")}`,
    );
  }
  return capability.verifiedBy[0]!;
}

/**
 * Adjudicate one failing verifying test: confirm the failure, re-drive the
 * capability against its requirement, and issue a {@link TriageVerdict}.
 * Never throws on a drive/runner failure — that is an `inconclusive` verdict.
 */
export async function runTriage(deps: TriageDeps, options: TriageOptions): Promise<TriageResult> {
  const capability = selectCapability(options.graph, options.capabilityId);
  const oldSpec = resolveVerifier(capability, options.spec);

  // 1. CONFIRM — re-run the old spec; a passing spec has nothing to triage.
  let oldRun: RunResult | undefined;
  try {
    const results = await deps.runner.run([{ id: `triage-old-${capability.id}`, specPath: oldSpec }], {
      targets: [options.target],
    });
    oldRun = results[0];
  } catch (err) {
    return {
      capability,
      oldSpec,
      verdict: {
        kind: "inconclusive",
        reason: `could not run the verifying spec: ${(err as Error).message}`,
      },
    };
  }
  if (oldRun !== undefined && oldRun.status === "passed") {
    return { capability, oldSpec, oldRun, verdict: { kind: "not_reproducible" } };
  }

  // 2. RE-DRIVE — the requirement text is the goal; the drive is the judge.
  const goal = options.goal ?? defaultGoal(capability);
  const prior = deps.learning ? await deps.learning.priorFailures(capability.id) : [];
  const driveOptions: DriveOptions = {
    capabilityId: capability.id,
    title: `verify ${capability.title}`,
    startUrl: options.startUrl,
    goal,
    ...(options.maxSteps !== undefined ? { maxSteps: options.maxSteps } : {}),
    ...(prior.length > 0 ? { priorFailures: prior.map((f) => f.reason) } : {}),
    ...(options.allowShell !== undefined ? { allowShell: options.allowShell } : {}),
    ...(options.allowedHosts !== undefined ? { allowedHosts: options.allowedHosts } : {}),
  };

  let drive: DriveResult;
  try {
    drive = await deps.drive(driveOptions);
  } catch (err) {
    // A model/browser outage says nothing about the product.
    return {
      capability,
      oldSpec,
      ...(oldRun !== undefined ? { oldRun } : {}),
      verdict: { kind: "inconclusive", reason: `re-drive failed to run: ${(err as Error).message}` },
    };
  }

  // 3. ADJUDICATE.
  const base = { capability, oldSpec, ...(oldRun !== undefined ? { oldRun } : {}), drive };

  if (!drive.finished || !sessionAssertsOutcome(drive.session)) {
    // The model could not drive and assert the requirement's outcomes on the
    // live product: the requirement is violated as far as a drive can tell.
    const reason = !drive.finished
      ? drive.stopReason === "gave_up"
        ? `re-drive gave up after ${drive.steps} step(s)` +
          (drive.gaveUpText !== undefined ? `: ${drive.gaveUpText}` : "")
        : `re-drive did not finish within the step budget (${drive.steps} steps)`
      : "re-drive finished but could not assert any observable outcome";
    return await recorded(deps, capability.id, goal, drive.steps, {
      ...base,
      verdict: { kind: "product_regression", reason },
    });
  }

  let candidate: CandidateTest;
  try {
    candidate = await deps.compiler.compile(drive.session);
  } catch (err) {
    return await recorded(deps, capability.id, goal, drive.steps, {
      ...base,
      verdict: { kind: "inconclusive", reason: `repair candidate failed to compile: ${(err as Error).message}` },
    });
  }

  const fidelity = await assessFidelity(deps.runner, candidate, { n: options.n, target: options.target });
  if (fidelity.stable) {
    // The capability verifies afresh: the product is fine, the old spec is stale.
    return { ...base, verdict: { kind: "stale_test", candidate, fidelity } };
  }

  // The re-drive held live but its spec did not stabilize — no confident
  // verdict either way (flake or infra, not proven regression).
  const reason =
    fidelity.errors !== undefined && fidelity.passed === 0
      ? `repair candidate never ran cleanly: ${fidelity.errors.join("; ")}`
      : `re-drive succeeded but its spec did not stabilize (${fidelity.passed}/${fidelity.attempts} green)`;
  return await recorded(deps, capability.id, goal, drive.steps, {
    ...base,
    verdict: { kind: "inconclusive", reason },
  });
}

/** Record a non-verifying triage outcome to failure-learning, then return it. */
async function recorded(
  deps: TriageDeps,
  capabilityId: string,
  goal: string,
  steps: number,
  result: TriageResult,
): Promise<TriageResult> {
  if (deps.learning && (result.verdict.kind === "product_regression" || result.verdict.kind === "inconclusive")) {
    await deps.learning.recordFailure({
      capabilityId,
      goal,
      reason: `[triage:${result.verdict.kind}] ${result.verdict.reason}`,
      steps,
    });
  }
  return result;
}
