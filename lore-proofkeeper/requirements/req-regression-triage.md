---
schema_version: 1
id: PK-KWGPQ2742QKS
type: requirement
---
# Triage Verdict — Stale Test or Broken Product

## Problem

A red verifying test only says something broke — not *which thing*. Without
adjudication, a maintainer investigates every failure by hand, and the two
failure classes demand opposite responses: a stale test needs a repaired spec,
a product regression needs a bug fix. QA agents without a requirements corpus
cannot make this distinction; Proofkeeper can, because the requirement text is
ground truth a fresh drive can be judged against. This requirement covers
slice 1 of the regression-triage roadmap: the verdict core and the CLI
command. The automated repair PR and the regression issue report follow in a
later slice.

## Requirements

- [REQ-001] `proofkeeper triage` takes a coverage source, a capability id, and a target URL; the capability's verifying spec is resolved from its `verified_by` edges, with `--spec` required (and validated) only when there are several.
- [REQ-002] The failure is confirmed first: the verifying spec is re-run against the target, and a passing spec yields a `not_reproducible` verdict with no re-drive.
- [REQ-003] A failing spec triggers a re-drive of the capability with the requirement-derived goal; a drive that finishes, asserts, and compiles to a spec that passes the fidelity gate yields `stale_test` with the repair candidate's path and fidelity as evidence.
- [REQ-004] A re-drive that gives up, exhausts its step budget, or asserts nothing yields `product_regression` with the honest reason as evidence.
- [REQ-005] Anything muddied by infrastructure — the verifying spec cannot run, the re-drive itself fails, the repair candidate never runs cleanly or does not stabilize — yields `inconclusive`, never a guessed verdict.
- [REQ-006] The exit code is the machine contract: 0 for stale test / not reproducible, 1 for product regression, 2 for usage errors, 3 for inconclusive; `--json` emits the stable structured verdict.
- [REQ-007] `product_regression` and `inconclusive` reasons are recorded to the failure-learning store; verifying outcomes record nothing.

## Success Metrics

- A renamed control (requirement unchanged) adjudicates as `stale_test` with a
  stable repair candidate, end to end in a real browser.
- A broken flow (outcome never reachable) adjudicates as `product_regression`
  naming the model's give-up reason.
- Exit codes 0/1/3 are distinguishable in CI without parsing output.

## Risks

- A model could mis-drive a healthy product into a false regression verdict.
  Mitigation: prior failure learning steers the re-drive, the verdict carries
  the full reason for human review, and the fidelity gate guards the opposite
  direction (no false stale-test without a stable repair).
- Confirming the failure re-runs a known-failing spec, which can be slow
  (action timeouts). Mitigation: bounded by the runner's existing wall-clock
  caps.

## Assumptions

- The requirement-derived goal (`defaultGoal`) carries enough observable
  intent to adjudicate against; ambiguity degrades to `inconclusive`.
- The trust boundary and resilience behavior of the ordinary drive apply
  unchanged to re-drives.

## Related Roadmaps

- regression-triage

## Verified By

- `tests/triage.test.ts`
- `tests/triage.integration.test.ts`
