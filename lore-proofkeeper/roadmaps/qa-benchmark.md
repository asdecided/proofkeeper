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
- The benchmark is **agent-agnostic** by construction: it is a property of the
  corpora, sample apps, and deterministic scoring — runnable against any
  autonomous-QA agent — with Proofkeeper as the reference agent. An industry
  benchmark Proofkeeper wins carries more weight than a product's own
  marketing page.

## Initiatives

### Benchmark harness

A runner that takes (sample app, corpus, agent config), runs the agent —
`proofkeeper qa` as the reference — per capability, and emits a
machine-readable result: verified/unverified per capability, fidelity
pass-rates, tokens in/out (already measured per drive), and wall-clock.
Deterministic re-scoring from recorded results, so publishing never requires
re-spending tokens.

The harness, sample apps, corpora, and results page live in
`itsthelore/rac-benchmarks` as a subdir member (`autonomousqa/`, alongside
`decisiongrounding/`), per the engine's repository-topology decision
(ADR-092: one repo per concern, subdir per member — benchmarks are the named
example). The benchmark is a thin consumer of two published contracts — the
Proofkeeper CLI (npm) and `rac export --graph` — so it belongs to the
benchmarks concern, not to either product's source. Proofkeeper's own repo
keeps only the release-gate hook that runs the pinned benchmark.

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
- `rac-benchmarks` remains the benchmarks-concern home (ADR-092), and the
  benchmark consumes Proofkeeper and rac only through their published
  contracts — the npm package and the graph export — never repo internals.
- Benchmark apps freeze on their own cadence, independent of Proofkeeper's
  CalVer line; the Proofkeeper release gate pins a benchmark version.

## Risks

- Overfitting the drive to benchmark apps. Mitigation: benchmark apps are
  frozen once published; new capabilities land as new apps, and the Dogfood
  corpus remains an independent signal.
- Cross-provider comparisons invite disputes. Mitigation: publish the exact
  harness config per result; scoring stays deterministic and re-runnable.

## Related Roadmaps

- visible-cost
- criteria-scenarios
