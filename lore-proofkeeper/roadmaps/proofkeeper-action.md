---
schema_version: 1
id: PK-KWGJQ8N8YK52
type: roadmap
---
# Proofkeeper GitHub Action

## Outcomes

- Adopting Proofkeeper on a repository is one YAML block: a published
  `itsthelore/proofkeeper-action@v1` runs scoped QA on pull requests and posts
  the evidence comment — no bespoke workflow authoring.
- The trust-boundary posture becomes the selling point it deserves to be: a
  security team can approve the action by reading its documentation — shell
  off by default, egress allowlisted to the product under test, observations
  redacted, write-backs only ever as human-reviewed PRs.
- Open-source distribution counters the closed-platform funnel: where DROID
  adoption means adopting Factory, Proofkeeper adoption is `npm i` or one
  Action reference, inspectable end to end.

## Initiatives

### Composite action

A composite action wrapping the existing scoped entry point
(`proofkeeper qa --config … --base-ref …`): pinned Node and package versions,
Playwright browser provisioning, inputs mapping to the CLI's existing flags
(config path, coverage source, concurrency, propose), and the model key
supplied via the consumer's secrets.

### Trust and permissions documentation

A security README for the action: exactly which permissions the workflow
needs (and that `contents: read` suffices without `--propose`), what egress
occurs and to where, what reaches the model provider after redaction, and how
`allowShell`/`allowedHosts` opt-ins behave in CI.

### Marketplace listing

Publish to the GitHub Marketplace with the Dogfood badge story: the action
runs on Proofkeeper's own repository, verifying Proofkeeper's own corpus,
before it is asked to verify anyone else's.

## Success Measures

- A fresh repository goes from no QA automation to a scoped-QA evidence
  comment on its next pull request by adding one workflow block and one
  secret.
- The action's own CI (dogfooding it on this repository) is green and
  required.
- The permissions documentation answers a security review without reading
  source.

## Assumptions

- The CLI's existing scoped mode and PR comment are the right surface to wrap;
  the action adds packaging, not behavior.
- Consumers accept bring-your-own-key economics (their secret, their spend).

## Risks

- Action version drift against the npm package. Mitigation: the action pins
  the package version and releases in lockstep with CalVer cuts.
- CI browser cold-start cost per run. Mitigation: document Playwright caching;
  scoped mode already limits drives to touched capabilities.

## Related Roadmaps

- autonomous-qa-enhancements
