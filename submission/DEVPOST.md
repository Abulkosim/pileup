# Devpost submission, field by field

Paste each block into the matching Devpost field. Real-desk facts here were approved by the owner on 2026-12-19/20.

## Project name
Pileup

## Elevator pitch
Answer once. Nobody's the last to know. Pileup finds the one cause behind many logistics requests, tells everyone waiting in their language, and closes nothing until their order moves.

## About the project
Paste everything between the lines.

---

## Inspiration
I lead the support team at a company that makes warehouse and shipping software. On October 27 we shipped a release. Over the next three days, nine customers wrote to us about it, in French and in English, each in their own words. It was one cause. We answered them one by one. By the third day we knew the cause, and the last of them were still waiting to hear it.

Behind every logistics request is something that isn't moving: labels that won't print, orders that won't leave the warehouse, a shop explaining the delay to its own customers. The cost of a slow pile isn't the tickets. It's the people waiting, each thinking they're alone.

Storm detectors catch the spike. A slow pile has none: one or two requests a day, across request types and languages. We wanted the answer we find once to reach everyone who's waiting.

## What it does
- Counts the people waiting, not just the tickets: "52 people haven't heard from us yet. The longest has waited 3 days."
- Reads every new request and places it in a pile with others that share a cause, by meaning, not matching text.
- Shows piles on a 7-day timeline inside the JSM queue, with why the requests belong together, in logistics words: carrier, destination, error, sites, clients, orders.
- Lets an agent fold, pull a request out, or accept and decline what the second layer proposes.
- On an empty project, loads an invented logistics desk (150 requests over a week, three languages) in one click, so anyone can watch piles form.
- Sends one update, written once, to every requester in their own language.
- Tells customers on the portal that they're not the only one ("8 other customers reported this"), and lets them confirm their orders are moving.
- Clears a request only when its order is verified moving.
- A Rovo agent answers "which piles are hurting orders right now?" and drafts updates. It can only draft and propose, never send.

## How we built it
- Forge: JSM queue page, request panel, portal action, Forge SQL, async events, a 5-minute scheduled trigger, Forge LLM, a Rovo agent with four actions.
- Two layers. Haiku 5.5 extracts a signature from each request in seconds. Sonnet 5.5 rereads the week and proposes merges, moves and splits, each with a reason. Code rules decide what applies by itself.
- UI built with Atlaskit and ADS tokens, light and dark, so it looks like today's Jira.
- No data leaves Atlassian. On deploy, Forge reports the production version as eligible for the Runs on Atlassian program.

## How we know it works
- Three invented ticket sets (436 tickets) written by a different model, with true groups labelled. Scored with B-cubed, recomputed by an independent script.
- On the two sets never used for tuning: F1 100.0 (196 tickets, 13 of 13 groups) and 98.9 (90 tickets, 6 of 6 groups). Zero merges of different causes.
- Without the second layer the holdout set drops to 95.2 and finds 4 of 6 groups. A rule-based baseline scores 67.9.
- Live on a Forge demo site (Jira Service Management with Rovo), the in-app demo load created the 150 dev-set requests. One run found all 9 true causes. The run in our video and screenshots shows 8. Late or uncertain requests wait as proposals for an agent.
- On our own desk: the same kind of whole-week review, run with a larger model outside the app on 100 real requests (read only, never shared), proposed 9 piles. Our team checked them: all 9 were right. The largest was the October 27 release, nine requests.

## Challenges we ran into
- Slow piles look like noise. The first layer alone missed piles that only make sense across days; the second layer fixed that without merging different causes.
- Never posting twice to a customer, and recovering after a crash mid-send. Sends are planned and journaled.
- Forge LLM is billed from the first token, so every call is budgeted and each site has a daily cap. Measured: loading and grouping all 150 demo requests, review passes included, costs about $0.50.
- Requests the app raises never come back as Jira events, so the demo load queues their reading itself. We found that only on a live site.

## Accomplishments that we're proud of
- It runs live on a production install: a judge can load the demo on an empty project and watch piles form in about 20 minutes.
- On test sets it never saw, it found every pile without once merging two different causes.
- On our own desk, the team checked every pile it proposed, and all nine were right.

## What we learned
- A slow pile only shows up when you look at the whole week, so the second layer rereads the week instead of each request alone.
- The cost of a pile is people, not tickets, so the queue now counts who hasn't heard from us and how long the longest has waited.

## What's next
- Order status from the WMS by webhook, so verifying needs no click.
- Marketplace listing.

---

## Built with
forge, forge-llm, forge-sql, rovo, jira-service-management, atlaskit, react, typescript

## Try it out links
- https://github.com/Abulkosim/pileup
- Install link: the full link in `submission/INSTALL_LINK.txt`

## Video demo link
https://youtu.be/YCmL-ucMWbc

## Image gallery
Upload from `submission/images/`, all 3:2. thumbnail.png is the thumbnail. Then, in order, with these captions:
1. gallery-1.png: Nine customers, one cause, answered one by one.
2. gallery-2.png: The queue grouped by cause, with who hasn't heard from you yet.
3. gallery-3.png: Fold a pile into one incident and draft one update in every language.
4. gallery-4.png: The customer sees the update in the portal and says whether their orders move.
5. gallery-5.png: Nothing closes until each order is moving again.
6. gallery-6.png: Ask Rovo which piles hurt most.

## Codegeist questions
- Category: Specialized Industries
- Bonus prize: Best Agents (Rovo)
- Installation link: the full link in `submission/INSTALL_LINK.txt`
- Testing instructions: paste `submission/TESTING.md`
- App ID: 0167eed5-10fb-4152-bb1c-fe438eb550ac
