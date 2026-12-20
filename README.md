# Pileup

A Forge app for Jira Service Management. When one cause (a carrier rule change, an integration break) reaches a logistics service desk as many separate requests over days, in different words and languages, Pileup folds them into one pile. It shows the pile's blast radius in orders, sends one update to every requester in their own language, and clears each request only when its order moves.

Built for Atlassian Codegeist 2026, Specialized Industries. It comes from our own desk: one release produced nine separate requests over three days, and we answered them one by one.

![Queue page](frontend/shots/main-1440x900.png)

## How it groups

Two layers:

1. **Instant.** Each new request is read by Haiku 5.5 through Forge LLM into a signature (carrier, site, country, error, order IDs, language). An incremental engine places it with vetoes and evidence; unsure cases are adjudicated.
2. **Reconcile.** Every few minutes Sonnet 5.5 rereads the last 7 days and proposes merges, moves and splits, each with a reason. Code rules decide what applies by itself; the rest is held for an agent.

Everything runs on Forge: Forge LLM, Forge SQL, async events, a scheduled trigger. No data leaves Atlassian.

## Measured

On invented ticket sets written by a different model (`data/`), scored with B-cubed by `eval/run.ts` and recomputed independently by `eval/checks/bcubed.py`:

| Set | Tickets | Used for tuning | F1 | Groups found | Merges across causes |
|---|---|---|---|---|---|
| dev | 150 | yes | 100.0 | 9 / 9 | 0 |
| hard | 196 | no | 100.0 | 13 / 13 | 0 |
| holdout | 90 | no | 98.9 | 6 / 6 | 0 |

On holdout, the first layer alone scores 95.2 (4 of 6 groups) and a rule-based baseline 67.9. Reports: `eval/results/*-tiered-sonnet.md`, `holdout-core.md`, `holdout-baseline.md`.

## Surfaces

| Agent queue page | Request panel | Customer portal |
|---|---|---|
| ![](frontend/shots/story-6-proposal.png) | ![](frontend/shots/panel-in-pile-400x640.png) | ![](frontend/shots/portal-told-fr-600x460.png) |

Plus a Rovo agent with four actions, also exposed over `rovo:mcp`.

## Run it

```sh
npm install
npm test               # unit and hardening tests
npm run typecheck
npm run eval -- --set dev --method tiered
cd frontend && npm install && npx vite build && node scripts/drive.mjs
```

Deploy: `forge deploy`, `forge install`. On an empty service project, the Pileup queue page offers **Load demo requests**: it creates the 150 invented requests of the dev set (no labels) as the calling agent, in batches, and piles form within minutes. `src/forge/seed/seed.ts` does the same from the CLI with one portal customer per requester.

Forge LLM is billed to the developer space from the first token. Each site has a daily AI budget, `PILEUP_DAILY_BUDGET_USD` (default 3); past it, new requests wait unread until the next UTC day and the page says so.

## Status

Not yet run on a live Jira site. What only a live site can confirm, and the accepted risks, are listed in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).
