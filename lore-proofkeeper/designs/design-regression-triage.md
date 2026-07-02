---
schema_version: 1
id: PK-KWGPQ30SFT0X
type: design
---
# Triage Verdict Core — Confirm, Re-Drive, Adjudicate

## Context

Slice 1 of the regression-triage roadmap: the adjudication core behind
`proofkeeper triage`. The whole pipeline already exists — graph loading,
capability selection with `verifiedBy` paths, the drive seam, the compiler,
the fidelity gate, failure learning — so this design is one orchestrator and
one command over reused parts, plus the verdict model that makes the outcome
trustworthy.

## User Need

A maintainer looking at a red verifying test needs to know, without hand
investigation, whether to fix the test or fix the product — with evidence
either way, and an honest "cannot tell" when infrastructure got in the way.

## Design

- **Verdict model** (`src/triage/triage.ts`): a discriminated union —
  `not_reproducible`, `stale_test` (carries the compiled repair candidate and
  its fidelity verdict), `product_regression` (carries the reason), and
  `inconclusive` (carries the reason). `runTriage` orchestrates:
  1. resolve the verifying spec (`resolveVerifier`: one entry ⇒ implicit,
     several ⇒ `--spec` required, wrong spec ⇒ named error);
  2. confirm — re-run the old spec; passing ⇒ `not_reproducible`;
  3. re-drive with the requirement-derived goal, threading prior failures and
     the trust boundary exactly as `runQa` does;
  4. adjudicate — finished + asserted + stable candidate ⇒ `stale_test`;
     gave up / budget / assertion-free ⇒ `product_regression`; everything
     else (runner error on the old spec, drive threw, candidate errored or
     failed to stabilize) ⇒ `inconclusive`.
- **Conservatism is the invariant.** The two actionable verdicts are only
  issued on clear evidence; instability and infrastructure noise never
  masquerade as either. A fresh spec that held live but flakes under the gate
  is `inconclusive`, not a regression.
- **CLI** (`src/cli.ts`): `parseTriageArgs` (pure, exported, `requireValue`
  guards like every sibling), human rendering (verdict line + evidence +
  next-step hint), `--json` stable contract, and `triageExitCode` — 0 stale /
  not-reproducible, 1 regression, 2 usage (via `TriageInputError` →
  `UsageError`), 3 inconclusive. Documented in USAGE.
- **Learning**: regression and inconclusive reasons are recorded with a
  `[triage:<kind>]` prefix so future drives and reports can distinguish
  triage-sourced knowledge.

## Constraints

- Reuse only: no new drive, compiler, gate, or runner behavior; the
  orchestrator composes existing seams and stays unit-testable with the same
  doubles as `runQa`.
- `runTriage` never throws for drive/runner failures — those are verdicts;
  it throws only `TriageInputError` (caller-fixable) and programming errors.
- Exit code 3 extends the CLI contract additively; 0/1/2 keep their meanings.

## Rationale

Confirming the failure before re-driving keeps the expensive, model-driven
step off the path for specs that pass locally (mis-configured CI, stale
checkout). Adjudicating on "finished + asserted + stable" reuses the exact
bar `runQa` sets for "verified", so a stale-test verdict means precisely
"this capability would verify afresh today".

## Alternatives

- **Diff the old and new specs to classify the failure.** Rejected for the
  verdict: spec text similarity is not evidence about the product; the live
  re-drive is. (A diff is useful *presentation* for the slice-2 repair PR.)
- **Auto-replace the stale spec immediately.** Rejected: write-backs are
  human-reviewed PRs (the trust boundary); slice 2 adds that path.
- **Treat an unstable repair as regression.** Rejected: the drive's
  assertions held live at record time, so instability is flake evidence, not
  product evidence.

## Accessibility

Not applicable — CLI text; the verdict line leads and the evidence follows.

## Style Guidance

Verdict words are loud and unambiguous (STALE TEST / PRODUCT REGRESSION /
INCONCLUSIVE); reasons are complete sentences carrying the model's own words
where they are the evidence.

## Open Questions

- Whether triage should accept a CI report (file of failing specs) and batch
  over capabilities. Deferred to a later slice alongside the repair PR.

## Related Requirements

- req-regression-triage

## Related Roadmaps

- regression-triage

## Status

Accepted
