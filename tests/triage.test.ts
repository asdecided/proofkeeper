/**
 * Regression triage — the re-drive verdict core (roadmap: regression-triage).
 *
 * The verdict must be earned: stale_test and product_regression only on clear
 * evidence; anything muddied by infrastructure is inconclusive. These tests
 * pin every verdict path with fake runner/drive doubles, plus the CLI
 * contract (parser, exit codes).
 */

import { describe, expect, it } from "vitest";

import { runTriage, resolveVerifier, TriageInputError, type TriageDeps } from "../src/triage/triage.js";
import { parseTriageArgs, triageExitCode, renderTriageResult, triageToJson } from "../src/cli.js";
import { computeCoverage } from "../src/coverage/model.js";
import { InMemoryLearningStore } from "../src/learning/store.js";
import type { Graph } from "../src/coverage/graph.js";
import type { RecordedSession } from "../src/compiler/actions.js";
import type { CandidateTest, Compiler } from "../src/compiler/types.js";
import type { CompiledTest, RunOptions, RunResult, RunStatus, Runner } from "../src/runner/types.js";
import type { DriveOptions, DriveResult } from "../src/agent/drive.js";

const GRAPH: Graph = {
  schema_version: "1",
  source: "demo",
  nodes: [
    { id: "REQ-A", type: "requirement", status: "Accepted", title: "Alpha" },
    { id: "REQ-TWO", type: "requirement", status: "Accepted", title: "Twice" },
    { id: "REQ-NONE", type: "requirement", status: "Accepted", title: "Bare" },
  ],
  edges: [
    { source: "REQ-A", target: "tests/a.spec.ts", type: "verified_by", directed: true, resolved: false },
    { source: "REQ-TWO", target: "tests/t1.spec.ts", type: "verified_by", directed: true, resolved: false },
    { source: "REQ-TWO", target: "tests/t2.spec.ts", type: "verified_by", directed: true, resolved: false },
  ],
};

const TARGET = { name: "local", baseURL: "http://localhost:3000/" };

class FakeCompiler implements Compiler {
  compile(session: RecordedSession): Promise<CandidateTest> {
    return Promise.resolve({
      id: "cand",
      specPath: "tests/generated/cand.spec.ts",
      title: session.title,
      fromSession: session,
    });
  }
}

/**
 * A runner scripted per spec path: the old spec's status comes from `oldSpec`,
 * every other run (the fidelity gate on the candidate) from `candidate` —
 * which may be a status, a sequence, or "throw".
 */
class ScriptedRunner implements Runner {
  private candidateCall = 0;
  constructor(
    private readonly oldSpec: RunStatus | "throw",
    private readonly candidate: (RunStatus | "throw")[] = ["passed"],
  ) {}
  run(suite: CompiledTest[], _options: RunOptions): Promise<RunResult[]> {
    const isOld = suite[0]!.id.startsWith("triage-old-");
    const script = isOld
      ? this.oldSpec
      : (this.candidate[Math.min(this.candidateCall++, this.candidate.length - 1)] ?? "passed");
    if (script === "throw") return Promise.reject(new Error("playwright run failed: browser hung"));
    return Promise.resolve(
      suite.map((t) => ({ testId: t.id, target: TARGET.name, status: script, durationMs: 1 })),
    );
  }
}

function drives(result: Partial<DriveResult> & { actions?: RecordedSession["actions"] }): TriageDeps["drive"] {
  return (options: DriveOptions) =>
    Promise.resolve({
      session: {
        ...(options.capabilityId !== undefined ? { capabilityId: options.capabilityId } : {}),
        title: options.title,
        startUrl: options.startUrl,
        actions: result.actions ?? [
          { type: "goto", url: options.startUrl },
          { type: "expectText", locator: { kind: "testId", testId: "status" }, text: "ok" },
        ],
      },
      finished: result.finished ?? true,
      stopReason: result.stopReason ?? "finished",
      ...(result.gaveUpText !== undefined ? { gaveUpText: result.gaveUpText } : {}),
      steps: result.steps ?? 3,
    } satisfies DriveResult);
}

const throwingDrive: TriageDeps["drive"] = () =>
  Promise.reject(new Error("model call failed twice: 502; retry: 502"));

function deps(runner: Runner, drive: TriageDeps["drive"], learning?: InMemoryLearningStore): TriageDeps {
  return { drive, compiler: new FakeCompiler(), runner, ...(learning ? { learning } : {}) };
}

const OPTIONS = { graph: GRAPH, capabilityId: "REQ-A", startUrl: "http://x/", target: TARGET, n: 2 };

describe("resolveVerifier", () => {
  const coverage = computeCoverage(GRAPH);
  const byId = (id: string) => [...coverage.verified, ...coverage.unverified].find((c) => c.id === id)!;

  it("uses the single verifier when the capability has exactly one", () => {
    expect(resolveVerifier(byId("REQ-A"))).toBe("tests/a.spec.ts");
  });

  it("requires --spec when there are several, naming them", () => {
    expect(() => resolveVerifier(byId("REQ-TWO"))).toThrow(TriageInputError);
    expect(() => resolveVerifier(byId("REQ-TWO"))).toThrow(/t1\.spec\.ts.*t2\.spec\.ts/);
    expect(resolveVerifier(byId("REQ-TWO"), "tests/t2.spec.ts")).toBe("tests/t2.spec.ts");
  });

  it("rejects a spec that does not verify the capability", () => {
    expect(() => resolveVerifier(byId("REQ-A"), "tests/other.spec.ts")).toThrow(/does not verify/);
  });

  it("rejects a capability with no verifying test", () => {
    expect(() => resolveVerifier(byId("REQ-NONE"))).toThrow(/no verifying test/);
  });
});

describe("runTriage verdicts", () => {
  it("not_reproducible — the old spec passes against this target", async () => {
    const result = await runTriage(deps(new ScriptedRunner("passed"), drives({})), OPTIONS);
    expect(result.verdict.kind).toBe("not_reproducible");
    expect(result.oldRun?.status).toBe("passed");
    expect(result.drive).toBeUndefined();
  });

  it("stale_test — the re-drive finishes, asserts, and its spec is stable", async () => {
    const result = await runTriage(deps(new ScriptedRunner("failed", ["passed", "passed"]), drives({})), OPTIONS);
    expect(result.verdict.kind).toBe("stale_test");
    if (result.verdict.kind === "stale_test") {
      expect(result.verdict.candidate.specPath).toBe("tests/generated/cand.spec.ts");
      expect(result.verdict.fidelity.stable).toBe(true);
    }
  });

  it("product_regression — the re-drive gives up, with the model's reason", async () => {
    const learning = new InMemoryLearningStore();
    const result = await runTriage(
      deps(new ScriptedRunner("failed"), drives({ finished: false, stopReason: "gave_up", gaveUpText: "no checkout button" }), learning),
      OPTIONS,
    );
    expect(result.verdict.kind).toBe("product_regression");
    if (result.verdict.kind === "product_regression") {
      expect(result.verdict.reason).toContain("no checkout button");
    }
    const recorded = await learning.priorFailures("REQ-A");
    expect(recorded.map((f) => f.reason).join()).toContain("[triage:product_regression]");
  });

  it("product_regression — a finished but assertion-free re-drive proves nothing held", async () => {
    const result = await runTriage(
      deps(new ScriptedRunner("failed"), drives({ actions: [{ type: "goto", url: "http://x/" }] })),
      OPTIONS,
    );
    expect(result.verdict.kind).toBe("product_regression");
    if (result.verdict.kind === "product_regression") {
      expect(result.verdict.reason).toContain("could not assert");
    }
  });

  it("inconclusive — the old spec cannot even run (runner error)", async () => {
    const result = await runTriage(deps(new ScriptedRunner("throw"), drives({})), OPTIONS);
    expect(result.verdict.kind).toBe("inconclusive");
    if (result.verdict.kind === "inconclusive") {
      expect(result.verdict.reason).toContain("could not run the verifying spec");
    }
  });

  it("inconclusive — the re-drive itself fails to run (model outage)", async () => {
    const learning = new InMemoryLearningStore();
    const result = await runTriage(deps(new ScriptedRunner("failed"), throwingDrive, learning), OPTIONS);
    expect(result.verdict.kind).toBe("inconclusive");
    if (result.verdict.kind === "inconclusive") {
      expect(result.verdict.reason).toContain("model call failed twice");
    }
    // A drive that never ran records nothing — there is no attempt to learn from.
    expect(await learning.priorFailures("REQ-A")).toHaveLength(0);
  });

  it("inconclusive — the fresh spec does not stabilize (flake, not proven regression)", async () => {
    const learning = new InMemoryLearningStore();
    const result = await runTriage(
      deps(new ScriptedRunner("failed", ["passed", "failed"]), drives({}), learning),
      OPTIONS,
    );
    expect(result.verdict.kind).toBe("inconclusive");
    if (result.verdict.kind === "inconclusive") {
      expect(result.verdict.reason).toContain("did not stabilize");
      expect(result.verdict.reason).toContain("1/2");
    }
    expect((await learning.priorFailures("REQ-A")).length).toBe(1);
  });

  it("inconclusive — the candidate never runs cleanly (runner errors on every attempt)", async () => {
    const result = await runTriage(
      deps(new ScriptedRunner("failed", ["throw", "throw"]), drives({})),
      OPTIONS,
    );
    expect(result.verdict.kind).toBe("inconclusive");
    if (result.verdict.kind === "inconclusive") {
      expect(result.verdict.reason).toContain("never ran cleanly");
    }
  });

  it("records nothing to learning on a stale_test verdict", async () => {
    const learning = new InMemoryLearningStore();
    await runTriage(deps(new ScriptedRunner("failed", ["passed", "passed"]), drives({}), learning), OPTIONS);
    expect(await learning.priorFailures("REQ-A")).toHaveLength(0);
  });
});

describe("triage CLI contract", () => {
  it("parses defaults and requirements", () => {
    const args = parseTriageArgs(["--graph-file", "g.json", "--capability", "REQ-A", "--url", "http://x/"]);
    expect(args).toMatchObject({
      graphFile: "g.json",
      capability: "REQ-A",
      url: "http://x/",
      baseUrl: "http://x/",
      n: 3,
      outDir: "tests/generated",
      allowShell: false,
      json: false,
    });
    expect(() => parseTriageArgs(["--url", "http://x/", "--capability", "R"])).toThrow(/--graph-file/);
    expect(() => parseTriageArgs(["--graph-file", "g.json", "--url", "http://x/"])).toThrow(/--capability/);
    expect(() => parseTriageArgs(["--graph-file", "g.json", "--capability", "R"])).toThrow(/--url/);
  });

  it("maps every verdict to its exit code — the code is the contract", async () => {
    const cases: [Runner, TriageDeps["drive"], number][] = [
      [new ScriptedRunner("passed"), drives({}), 0], // not_reproducible
      [new ScriptedRunner("failed", ["passed", "passed"]), drives({}), 0], // stale_test
      [new ScriptedRunner("failed"), drives({ finished: false, stopReason: "gave_up" }), 1], // regression
      [new ScriptedRunner("failed"), throwingDrive, 3], // inconclusive
    ];
    for (const [runner, drive, code] of cases) {
      const result = await runTriage(deps(runner, drive), OPTIONS);
      expect(triageExitCode(result)).toBe(code);
    }
  });

  it("renders the verdict for humans and emits the stable JSON contract", async () => {
    const result = await runTriage(deps(new ScriptedRunner("failed", ["passed", "passed"]), drives({})), OPTIONS);
    const human = renderTriageResult(result);
    expect(human).toContain("Verdict: STALE TEST");
    expect(human).toContain("Repair candidate: tests/generated/cand.spec.ts");

    const json = JSON.parse(triageToJson(result)) as Record<string, unknown>;
    expect(json["verdict"]).toBe("stale_test");
    expect(json["candidateSpec"]).toBe("tests/generated/cand.spec.ts");
    expect(json["oldSpec"]).toBe("tests/a.spec.ts");
  });
});
