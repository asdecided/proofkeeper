---
schema_version: 1
id: PK-KWGJQABQ1SQQ
type: roadmap
---
# Cost as a Feature

## Outcomes

- Autonomous QA at a price you can see: every drive's token spend is visible
  where decisions are made (QA summary, scoped PR comment), a runaway drive
  halts at a budget instead of surprising an invoice, and easy turns can be
  routed to cheap models without changing Proofkeeper.
- Cost becomes a wedge against closed platforms: a BYOK consumer can measure,
  bound, and optimize spend per verified capability — numbers a platform
  black-box cannot show.

## Initiatives

### Budget enforcement

Turn the measured usage (adapters already surface provider tokens per turn,
accumulated per drive) into a limit: a `--max-tokens` cap per drive/run that
stops the loop at the boundary with an honest "budget exhausted" unverified
reason — recorded to failure-learning like any other stop, never a crash.

### Cost in the evidence

Spend lines in the QA summary and the scoped PR comment: tokens in/out per
capability and per run, so the reviewer reading the verification evidence
also sees what it cost — and the per-capability history makes expensive
capabilities visible over time.

### Wayfinder composition

Route by complexity without embedding a router: Proofkeeper keeps exactly one
model seam (`OPENAI_BASE_URL`), and a Wayfinder endpoint behind it sends
trivial turns to a cheap model and hard turns to a strong one. Compose, don't
embed — routing stays a separate product (per the engine's recorded Wayfinder
boundary decisions), and Proofkeeper's only contribution is documenting the
composition and verifying the adapter behaves identically through it.

## Success Measures

- A drive with `--max-tokens` below its natural spend stops at the cap with
  the budget named in its unverified reason; one with headroom is unaffected.
- The scoped PR comment shows per-capability token totals.
- The same corpus verified through a Wayfinder endpoint reports a materially
  lower cost per verified capability than a single strong model, measured by
  the qa-benchmark harness.

## Assumptions

- Provider usage fields remain the stable cost signal (already mapped by both
  adapters).
- Wayfinder speaks the OpenAI-compatible surface, so composition needs no new
  adapter.

## Risks

- A too-tight default budget would fail honest drives. Mitigation: no default
  cap — budgets are explicit operator opt-ins, like the shell.
- Cost lines could drown the evidence comment. Mitigation: one line per
  capability, totals in the summary row.

## Related Roadmaps

- autonomous-qa-enhancements
- qa-benchmark
