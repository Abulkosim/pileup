# Pileup

**Answer once. Nobody's the last to know.**

[Watch the 3-minute demo](https://youtu.be/YCmL-ucMWbc)

I lead the support team at a company that makes warehouse and shipping software. On October 27 we shipped a release. Over the next three days, nine customers wrote to us about it, in French and in English, each in their own words. It was one cause. We answered them one by one. By the third day we knew the cause, and the last of them were still waiting to hear it.

Behind every logistics request is something that isn't moving: labels that won't print, orders that won't leave the warehouse, a shop that has to explain the delay to its own customers. The cost of a slow pile isn't the tickets. It's the people waiting.

Pileup is a Forge app for Jira Service Management. It sees when one cause (a carrier rule change, a broken integration, a release) reaches the desk as many separate requests over days, in different words and languages, and folds them into one pile. It shows who is still waiting and for how long. Agents can send one update in French, English or Spanish and clear the pile once every request is verified. Clearing a pile does not close the Jira requests.

Built for Atlassian Codegeist 2026, Specialized Industries.

![Queue page](frontend/shots/main-1440x900.png)

## How it groups

Two layers:

1. **Instant.** Each new request is read by Haiku 5.5 through Forge LLM into a signature (carrier, site, country, error, order IDs, language). An incremental engine places it with vetoes and evidence; unsure cases are adjudicated.
2. **Reconcile.** Every five minutes Pileup checks whether a review is due. After 25 new requests, or after midnight UTC if any new requests came in, Sonnet 5.5 rereads the last 7 days. It proposes merges, moves and splits, each with a reason. Code rules decide what applies automatically and what needs an agent.

Everything runs on Forge: Forge LLM, Forge SQL, async events, a scheduled trigger. No data leaves Atlassian.

## Measured

On invented ticket sets written by a different model (`data/`), scored with B-cubed by `eval/run.ts` and recomputed independently by `eval/checks/bcubed.py`:

| Set | Tickets | Used for tuning | F1 | Groups found | Merges across causes |
|---|---|---|---|---|---|
| dev | 150 | yes | 100.0 | 9 / 9 | 0 |
| hard | 196 | no | 100.0 | 13 / 13 | 0 |
| holdout | 90 | no | 98.9 | 6 / 6 | 0 |

On holdout, the first layer alone scores 95.2 (4 of 6 groups) and a rule-based baseline 67.9. Reports: `eval/results/*-tiered-sonnet.md`, `holdout-core.md`, `holdout-baseline.md`.

On our own desk: the same kind of whole-week review, run on 100 real requests from three weeks (read only; they never leave our machines and are not in this repo), proposed 9 piles. Our team checked them: all 9 were right. The largest was the October 27 release, nine requests.

Live, on a Forge demo site with Rovo: the in-app demo load replays the dev set as real requests, and Pileup groups them with no merge of different causes.

## Surfaces

| Agent queue page | Request panel | Customer portal |
|---|---|---|
| ![](frontend/shots/story-6-proposal.png) | ![](frontend/shots/panel-in-pile-400x640.png) | ![](frontend/shots/portal-told-fr-600x460.png) |

Plus a Rovo agent with four actions.

## Run it

```sh
npm install
npm test               # unit and hardening tests
npm run typecheck
npm run eval -- --set dev --method tiered  # uses the claude CLI on cache misses
(cd frontend && npm install && npm run build && CHROME=/path/to/chrome-headless-shell node scripts/drive.mjs)
```

Replace `/path/to/chrome-headless-shell` with your Chromium executable. Run `forge deploy` and `forge install` from the repo root. On an empty service project, the Pileup queue page offers **Load demo requests**. It creates the 150 invented requests of the dev set (no labels) as the calling agent, in batches. The CLI seeder (`src/forge/seed/seed.ts`) uses one portal customer per requester. Set `PILEUP_DEMO=1` in Forge for the app to read the seeder's times, sites and channels.

Forge LLM is billed to the developer space from the first token. Each site has a daily AI budget, `PILEUP_DAILY_BUDGET_USD` (default 3); past it, new requests wait unread until the next UTC day and the page says so.

## Status

Running in production on a Forge demo site (Jira Service Management with Rovo). What the live site confirmed, and the accepted risks, are listed in [KNOWN_ISSUES.md](KNOWN_ISSUES.md). How to try it: [submission/TESTING.md](submission/TESTING.md).
