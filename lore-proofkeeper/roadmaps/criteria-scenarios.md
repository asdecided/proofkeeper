---
schema_version: 1
id: PK-KWGJQ7WACJYP
type: roadmap
---
# Acceptance-Criteria Scenarios

## Outcomes

- "Verified" deepens from *one test exists for the capability* to *every
  stated acceptance criterion is exercised and asserted* — including negative
  paths ("checkout refuses an expired card"), which single-goal drives rarely
  attempt.
- Test plans stop being model-invented and become requirement-derived: the
  scenarios a drive attempts are auditable against the artifact a human
  already reviewed, where prompt-driven QA agents invent coverage the reviewer
  must take on faith.
- Coverage reporting tells a maintainer *which criteria* of a capability are
  unverified, not merely that the capability has a test.

## Initiatives

### Criteria extraction

Read a requirement's `## Acceptance Criteria` (and `## Requirements` outcome
statements) through the published contract and derive one drive goal per
criterion — phrased as the observable outcome to assert, with negative-path
criteria flagged so the drive knows it is proving a refusal.

### Per-criterion drives

Run one drive per criterion through the existing loop (bounded by the scoped
pool's concurrency), each compiling to its own spec with a criterion-tagged
title, each gated on fidelity independently. A criterion whose drive gives up
or asserts nothing is unverified with its own reason — one criterion's failure
never hides another's success.

### Scenario-level coverage

Extend the coverage read-model and PR comment: a capability shows N/M criteria
verified, with per-criterion `## Verified By` entries written back through the
existing merge path (the dedup already keys on the spec reference).

## Success Measures

- A requirement with three acceptance criteria yields three goals, three
  drives, and up to three verifying specs — visible as 3/3 (or 2/3 with the
  gap named) in `proofkeeper coverage`.
- A negative-path criterion produces a spec asserting the refusal behavior,
  green under the fidelity gate.
- The scoped PR comment shows criteria-level verification for touched
  capabilities.

## Assumptions

- Acceptance criteria are written as observable outcomes (the corpus template
  already prompts for this); prose criteria that name no observable outcome
  are surfaced as "not driveable" rather than silently skipped.
- The graph contract exposes enough of the requirement body to extract
  criteria without parsing engine internals.

## Risks

- Criterion decomposition multiplies drive cost by M. Mitigation: scoped runs
  only re-verify criteria the change touches, and the visible-cost roadmap
  bounds spend.
- Over-granular criteria produce trivial specs. Mitigation: the
  assertion-required rule already refuses outcome-free sessions; the coverage
  report keeps humans in the loop on criterion quality.

## Related Roadmaps

- autonomous-qa-enhancements
- visible-cost
