# Devpost text (draft 1)

Not submitted. Every line marked [OWNER] uses a fact from the owner's real desk and needs their yes; otherwise use the fallback. Numbers come from `eval/results/`; rerun before submitting if the core changes.

## Name
Pileup

## Tagline (under 200 chars)
One cause, many tickets. Pileup folds slow piles of logistics requests into one incident, tells every customer in their language, and clears each request only when its order moves.

## Category and bonus
- Category: Specialized Industries.
- Bonus: Best Agents (Rovo). Decide against Teamwork Graph before submitting.

## Inspiration
- We run a service desk for warehouse and shipping software, about seven requests a day. After one of our releases, nine customers filed nine separate requests in three days. Same cause, different people, different words, French and English. We answered them one by one and saw the pattern late. (Owner approved this line on 2026-12-19.)
- Storm detectors need a spike. A slow pile has none: one or two requests a day, across request types and languages.

## What it does
- Reads every new request and places it in a pile with others that share a cause, by meaning, not matching text.
- Shows piles on a 7-day timeline inside the JSM queue, with why the requests belong together, in logistics words: carrier, destination, error, sites, clients, orders.
- Lets an agent fold, pull a request out, or accept and decline what the second layer proposes.
- On an empty project, loads an invented logistics desk (150 requests over a week, three languages) in one click, so anyone can watch piles form.
- Sends one update, written once, to every requester in their own language.
- Shows customers on the portal that their request is part of a known problem, and lets them confirm their orders are moving.
- Clears a request only when its order is verified moving.
- A Rovo agent answers "which piles are hurting orders right now?" and drafts updates. It can only draft and propose, never send.

## How we built it
- Forge: JSM queue page, request panel, portal action, Forge SQL, async events, a 5-minute scheduled trigger, Forge LLM, a Rovo agent with four actions, the same actions over `rovo:mcp`.
- Two layers. Haiku 5.5 extracts a signature from each request in seconds. Sonnet 5.5 rereads the week and proposes merges, moves and splits, each with a reason. Code rules decide what applies by itself.
- UI built with Atlaskit and ADS tokens, light and dark, so it looks like today's Jira.
- No data leaves Atlassian.

## How we know it works
- Three invented ticket sets (436 tickets) written by a different model, with true groups labelled. Scored with B-cubed, recomputed by an independent script.
- On the two sets never used for tuning: F1 100.0 (196 tickets, 13 of 13 groups) and 98.9 (90 tickets, 6 of 6 groups). Zero merges of different causes.
- Without the second layer the holdout set drops to 95.2 and finds 4 of 6 groups. A rule-based baseline scores 67.9.
- Live on a Forge demo site (Jira Service Management with Rovo): the in-app demo load created the 150 dev-set requests, and Pileup found 9 causes, the true number, with zero merges of different causes; a few late requests waited as proposals for an agent.
- [OWNER] Only if the owner judges private/real/REVIEW.md: "On 100 real requests from our own desk, our team checked every pile it proposed: N of 9 were right." Otherwise drop this line.

## Challenges
- Slow piles look like noise. The first layer alone missed piles that only make sense across days; the second layer fixed that without merging different causes.
- Never posting twice to a customer, and recovering after a crash mid-send. Sends are planned and journaled.
- Forge LLM is billed from the first token, so every call is budgeted and each site has a daily cap. Measured: loading and grouping all 150 demo requests, review passes included, costs about $0.50.
- Requests the app raises never come back as Jira events, so the demo load queues their reading itself. We found that only on a live site.

## What's next
- Order status from the WMS by webhook, so verifying needs no click.
- Marketplace listing.

## Built with
forge, forge-llm, forge-sql, rovo, rovo-mcp, jira-service-management, atlaskit, react, typescript

## Links
- Install link: (after production deploy)
- Video: (after upload)
