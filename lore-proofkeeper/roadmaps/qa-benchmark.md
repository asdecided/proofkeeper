---
schema_version: 1
id: PK-KWGJQ9J6X473
type: roadmap
---
# Public Deterministic QA Benchmark

## Outcomes

- "Better than DROID" becomes an argument anyone can re-run instead of a
  claim: a public benchmark reporting verified-capability rate, token cost,
  and wall-clock per capability across open sample applications with seeded
  corpora.
- Scoring is deterministic — a capability is verified iff its compiled spec
  passes the fidelity gate against the sample app — no embeddings, no LLM
  judge, matching the engine's recorded evaluation philosophy (ADR-066).
- The benchmark doubles as the public launch artifact (Show HN) and as a
  regression harness for Proofkeeper itself: a change that drops the
  verified rate on the benchmark apps is visible before release.

## Initiatives

### Benchmark harness

A runner that takes (sample app, corpus, model config), runs `proofkeeper qa`
per capability, and emits a machine-readable result: verified/unverified per
capability, fidelity pass-rates, tokens in/out (already measured per drive),
and wall-clock. Deterministic re-scoring from recorded results, so publishing
never requires re-spending tokens.

### Sample apps and corpora

Three to four small open apps spanning the drive modalities — a browser flow
app, an API service, a CLI tool, and a browser extension — each with a seeded
Lore corpus whose requirements carry acceptance criteria of graded difficulty,
including negative paths and deliberately ambiguous cases that *should* score
as honestly unverified.

### Published results

A results page (and per-release history) generated from the harness output:
rates by app, by modality, and by model — the BYOK story made concrete by
publishing the same benchmark across several providers.

## Success Measures

- A third party can clone the benchmark, set one API key, and reproduce the
  published numbers within the run-to-run variance the page itself states.
- Every Proofkeeper release links its benchmark results; a regression in
  verified rate blocks the release the way Dogfood blocks a merge.
- The benchmark distinguishes models measurably (same harness, different
  verified rates/costs), demonstrating the routing thesis the visible-cost
  roadmap builds on.

## Assumptions

- Small seeded apps are representative enough to be meaningful; the benchmark
  measures the agent loop, not app complexity records.
- Publishing honest unverified rates (not 100%) is a credibility feature, not
  a marketing liability.

## Risks

- Overfitting the drive to benchmark apps. Mitigation: benchmark apps are
  frozen once published; new capabilities land as new apps, and the Dogfood
  corpus remains an independent signal.
- Cross-provider comparisons invite disputes. Mitigation: publish the exact
  harness config per result; scoring stays deterministic and re-runnable.

## Related Roadmaps

- visible-cost
- criteria-scenarios
