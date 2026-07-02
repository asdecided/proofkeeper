---
schema_version: 1
id: PK-KWGJQ71B3KEN
type: roadmap
---
# Regression Triage — Stale Test or Broken Product

## Outcomes

- When a committed `## Verified By` test fails, the maintainer learns *which
  thing broke*: the test (the UI changed but the requirement still holds) or
  the product (the requirement itself is now violated) — with evidence, not a
  red X to investigate by hand.
- Verified coverage stays verified over time: stale tests are repaired through
  the same human-reviewed PR path that created them, so the corpus's
  `verified_by` edges never silently rot.
- Proofkeeper's structural advantage over prompt-driven QA agents becomes a
  shipped capability: a requirements corpus is ground truth that lets test
  failure be *adjudicated*, not just reported. Agents without one (Factory
  DROID's automated-qa, QA Wolf's maintained suites) can update a broken test
  or escalate it, but cannot say whether the product still does what it is
  supposed to do.

## Initiatives

### Triage command

A `proofkeeper triage` entry point: given a failing verifying test (or a CI
report of one), load the capability it verifies from the graph, re-run the
committed spec to confirm the failure, and open the triage loop. Same exit-code
discipline as the rest of the CLI: distinct codes for "test repaired",
"product regression", and "inconclusive".

### Re-drive verdict

The adjudication core: re-drive the capability against the requirement text
(the same drive → record → compile loop), then compare. A fresh drive that
finishes and asserts the requirement's outcomes while the old spec fails means
the test went stale; a fresh drive that cannot satisfy the requirement's
outcomes means the product regressed. The verdict carries the evidence — the
failing assertion, the fresh session's steps, and the requirement lines they
map to.

### Repair write-back

For a stale-test verdict, compile the fresh session and propose the updated
spec through the existing write-back path — a human-reviewed PR replacing the
old verifier, never a silent self-heal (the trust boundary stays PR review).
For a regression verdict, open an issue-shaped report instead: capability,
requirement lines violated, trace, and the diff between recorded and observed
behavior.

### Failure-learning integration

Triage verdicts feed the learning store: repaired-test causes steer future
drives toward more resilient locators and assertions; regression reports
accumulate per capability so flaky products are visible over time.

## Success Measures

- A deliberately introduced UI rename (requirement unchanged) yields a
  stale-test verdict and a repair PR whose new spec passes the fidelity gate.
- A deliberately introduced behavior break (requirement violated) yields a
  regression verdict naming the violated requirement lines, with a trace.
- No triage outcome ever writes to a base branch; every repair is a PR.

## Assumptions

- Requirements carry enough observable intent (acceptance criteria, outcome
  statements) for a re-drive to adjudicate against; where they do not, the
  verdict is honestly "inconclusive" rather than guessed.
- The fidelity gate remains the acceptance bar for any repaired spec.

## Risks

- A model may "repair" a test into asserting the broken behavior. Mitigation:
  the verdict is grounded in the requirement text, the repair PR shows the
  old/new assertions side by side, and a human reviews it.
- Re-drives spend tokens on every CI failure. Mitigation: triage runs on
  demand (or on a verifying-test failure only), and the visible-cost roadmap
  gives it a budget.

## Related Roadmaps

- autonomous-qa-enhancements
- visible-cost
