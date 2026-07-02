---
schema_version: 1
id: PK-KWGJQB3VB72P
type: roadmap
---
# Cross-Target Fidelity

## Outcomes

- The word "stable" gains statistical weight: a committed test has survived
  re-runs across more than one browser/target and cold conditions, not N
  back-to-back runs in one process — closing the gap between "passed the gate
  locally" and "stays green in CI".
- Flakiness is reported as a rate with a quarantine band, not a boolean: a
  reviewer sees 9/10 with the failing condition named, and near-misses are
  quarantined with evidence instead of silently committed or discarded.

## Initiatives

### Attempt matrix

Extend the fidelity gate to distribute its N attempts across a configured
matrix — browsers (chromium first, then webkit/firefox where installed) and
targets (the environments the config already declares) — reusing the runner's
existing per-target loop and the verdict's per-attempt `runs`/`errors`
plumbing.

### Pass-rate policy

Make acceptance a policy, not a constant: `stable` remains all-green by
default, but the verdict reports the pass rate per matrix cell, and a
configurable quarantine band (e.g. ≥80% but not 100%) marks a candidate
"flaky — quarantined" with per-cell evidence, distinct from "failed".

### Cold-condition attempts

At least one attempt per assessment runs cold (fresh browser process, fresh
context) so recording-time warmth cannot mask timing dependence — the failure
mode most likely to surface later in CI.

## Success Measures

- A test that passes chromium but fails webkit is quarantined with the cell
  named, never committed.
- A ~10–20% flaky test (simulated) is caught by the matrix at materially
  higher probability than by N=3 same-process runs, demonstrated in the test
  suite with a scripted runner.
- Verdict output (CLI and PR comment) shows per-cell pass rates without
  changing the exit-code contract.

## Assumptions

- The Runner interface's target list and the verdict's existing pass/error
  fields are sufficient plumbing; this is gate policy, not a runner rewrite.
- CI runners can provision the additional browsers where the matrix asks for
  them; the matrix degrades gracefully to what is installed.

## Risks

- Matrix attempts multiply gate cost. Mitigation: the matrix is configuration
  (default stays current behavior); scoped runs can use a narrow matrix and
  releases a wide one.
- Quarantine bands could normalize flakiness. Mitigation: quarantined is
  still unverified — the band only changes the reported reason and evidence.

## Related Roadmaps

- autonomous-qa-enhancements
- qa-benchmark
