# Known issues

Left open after hardening rounds 1–3 (review/r1-resolution.md, review/r2-resolution.md, review/r3-resolution.md). Each item gives its
trigger, its impact and why it is acceptable for now.

## Confirmed live (Dec 19–20, Forge demo site, development environment)

- **1. Public comments:** an update posted through the platform comment API shows as public in JSM (`public: true` from the servicedesk comment API), in each requester's language.
- **2. Permission keys:** the agent check and the batched permission check work; agents see their queue.
- **3. asUser in the portal:** a licensed user answering on their own request posts their public comment ("My orders are moving again."). Not tried as an unlicensed portal-only customer. A user who is not the requester is refused.
- **4b. Idempotent DDL:** all 55 migrations ran on install and on upgrade, with no error.
- **Parent incident:** created on a customer-service project with no Incident, Problem or Task type (type Support), linked to every request.
- **Demo load:** 150 requests created as the agent; their created events never arrive (the trigger's `ignoreSelf` drops events of requests the app raised, even as the user), so the load queues each ingest itself and the sweep re-queues stragglers.
- **Model limits:** a 150-request burst hit Forge LLM's 500k tokens/minute per site; retries recovered every request.

## To verify on the first live deploy

1. **Public comments go through the platform comment API.** Updates are posted with `POST /rest/api/3/issue/{key}/comment`, with `sd.public.comment {internal: false}` set explicitly and the delivery reference as a second property. JSM is then asked whether the customer sees the comment. A comment JSM shows as internal fails its delivery with a reason, so it is never counted as told. Not yet confirmed on a live site. Check the first send in the portal.
2. **Jira permission keys and limits.** `SERVICEDESK_AGENT` (agent check) and `POST /rest/api/3/permissions/check` (batches of 500 issue ids as the user) are assumed. Every failure counts as no access, so if either is off, agents see an empty queue or are refused.
3. **asUser in the customer portal.** `answerRequestStatus` posts the customer's comment with `asUser()` from the portal function. If Forge refuses `asUser` for unlicensed portal customers, the answer is still recorded and `posted: false` comes back.
4. **The incident token is found through the `jira:entityProperty` index.** After a create whose response was lost, Pileup waits 10 minutes for the index before it creates again (with the same token). If indexing takes longer than that, a second incident is possible. Both incidents carry the same token, so the duplicate is detectable.
4b. **Idempotent DDL.** Migrations use `ADD COLUMN IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`. TiDB documents both, but they were tested only in the fake: the MySQL parser cannot read them, so the fake validates the rest of each statement and applies the existence check itself. Check the first install's migration log.
5. **New scope `manage:servicedesk-customer`.** Only `GET /rest/servicedeskapi/organization?accountId=` uses it (an experimental endpoint), but the consent screen shows a scope that could manage customers. Admins re-consent on upgrade.

## Accepted residual risks

6. **In-flight deliveries.** A delivery claimed before a pull-out still posts once, because its POST is already under way. Every unclaimed delivery is cancelled.
7. **Delivery lease.** A second owner can claim a delivery only after its 10-minute lease ends. Forge's 180 s outbound limit makes a longer POST impossible.
8. **The engine lock is held during adjudication.** An ingest keeps the project lock through its adjudication calls (up to two model calls). A UI action that waits more than 10 seconds gets "Pileup is updating its piles. Try again in a minute." Reconcile passes no longer hold the lock during their model call.
9. **More proposals wait for an agent.** On top of the code rules, any proposal whose piles changed while the model was thinking, or from a pass that resumed after a crash, is held. On a busy desk, more passes end with pending proposals.
10. **Late tickets are not replayed.** A ticket processed after later ones is scored against the members that existed at its creation time. Tickets after it are not regrouped; the next reconcile pass can propose that.
11. **Global references are recognized by shape.** Every reference is per customer, except UPS 1Z, UPU S10 and all-digit numbers of 12 or more digits, which match across customers. A shop number of that shape would still tie two customers together. A reference kept only because its digits appear in the text may carry a model-added prefix, but within one customer only.
12. **The prompt is bounded by characters, not tokens** (600k characters, about 150k tokens). A window over the limit even without descriptions fails the pass with "the review window is too large". There is no partial window.

## Not done in this round

13. **Records stay keyed by issue key (no tombstones).** Round 2 added: ingest refuses a key that now answers as another issue, and edits to summary, description or reporter refresh the stored copy. Issue ids are stored and used for permission checks and delete or move lookups, but every table's primary key is still the issue key. A request moved into the project from elsewhere is not ingested. A moved request leaves Pileup through the update event; if that event is lost, its stale copy stays until someone acts on it (then the consumer's re-read cancels its delivery).
14. **The queue still reads the whole 30-day window per call** (paged in SQL). Very large desks rely on `boundView`, which drops descriptions, then the oldest one-offs, with a note. The UI has no server-side paging.
15. **The seeder cannot set a replay id before ingestion.** The JSM create-request API cannot set issue properties. Mitigations: in demo mode, ingest waits up to 3 minutes for the marker, and orphan adoption requires the seeder's own account as creator.
16. **Merges of folded or sent piles are refused, not merged.** History is never lost. An agent pulls requests out instead.
17. **A customer's "moving" counts as verification**, like an agent's. Product decision for the lead.
18. **Old tables are left in place.** `verifications` (old rows are not migrated, pre-launch) and the `tickets_since_pass` column are unused. Done journal headers are never pruned (small rows).

## Deferred in round 2

19. **The approving agent's own permissions are not re-checked at delivery.** Delivery re-reads each request and cancels it if it was deleted, moved, or changed reporter or security level since approval. It does not re-check whether the approving agent still holds their role, because that needs offline user impersonation (`asUser(accountId)` from a consumer) and a new manifest permission. Trigger: an agent loses project access during the minutes a send runs, with no change to the request. Impact: requests they approved before losing access are still written to.
20. **Several incidents carrying one token are not escalated.** The create intent is recorded before the POST, and only an app-created, same-project, non-subtask issue counts as a match. If two such issues exist (index lag over 10 minutes), the oldest is used, without an alert.
21. **Agents do not see the model's reason for a proposal.** `reason` is Pileup's own description of the operation, and warnings are code-written. The model's line could describe requests the agent cannot open. Impact: less context when accepting. A safe version would need provenance for every ticket the reason mentions.
22. **Portal answers have no submission id.** Answers are serialized per project, and a repeat of the same answer within 10 minutes is not posted again. Trigger: a retry after 10 minutes, or a lost response on a different answer. Impact: one extra customer comment.
23. **No durable inbox for ingest and forget jobs.** They now retry for about a day (as long as Forge keeps the event). A request whose Jira reads fail for longer than that is lost; a forget lost the same way leaves a stale copy. Both are logged.
24. **Project deletion is not handled.** Forge sends no per-issue events for a cascading project delete, so the deleted project's tickets, signatures and pending work stay in SQL until the app is uninstalled (uninstall drops the app's SQL). Forget now also removes the reply row.
25. **Rows within one pile are not paged.** Members and update rows of one cluster are read in one query each, with descriptions cut and no bodies. The UI response is bounded in bytes, with a cap on members per pile. A pile of several thousand requests could approach the 4 MiB SQL response limit.
26. **Proposals are not paged.** The oldest 500 pending proposals are checked with one batched permission call. Proposals the caller cannot see still take places in that window.
27. **The schema is checked on every invocation.** That is one SQL read when nothing is pending, the price of not caching readiness across installations in a warm runtime. Only background functions migrate (round 3). Right after install, until the install consumer or the 5-minute sweep has run, UI calls answer "still setting up".
28. **A journal replay restarts from its first statement.** Statements are idempotent and each is under 700 kB, so a restart is safe; a very large merge replays in full.
29. **A refused link is final for that send.** It is reported in the send's error, and the next update retries it.

## Deferred in round 3

30. **Request participants and organization sharing are not part of the approval.** Delivery re-checks the reporter, security level, project and issue id, but not participants or organization sharing. Trigger: someone adds a participant or shares the request with an organization between the agent's send and the POST (seconds to minutes). Impact: that person can also see the update. Covering it would cost two more JSM reads per recipient.
31. **A portal answer can post twice in one window.** Every answer records its outcome and dedupes posted retries. Trigger: the function dies between a successful comment POST and the commit of its record. Impact: one extra customer comment on retry.
32. **The instant tier's adjudication keeps its authority.** A ticket in the ask band (for example carrier plus symptom) joins on the model's "yes". This is the evaluated design (dev F1 97.5 instant, 100 with reconcile). It is bounded by the vetoes, and reconcile and the agent see it afterwards. Requiring more evidence would change measured grouping. The prompt marks ticket text as data. Rovo now gets only structured facts (round 3).
33. **Resuming a demo seed with `--limit` can shift the timeline.** The replay anchor is computed from the subset, so a later full run anchors differently. Operator tooling only: seed the full set in one run.
34. **`audience` is optional.** A send is bound to the reviewed recipients only when the UI passes `audience`; without it a request that joined while the draft was open is included, as before.


## Frontend

Left open after the round 3 frontend review (review/r3-frontend-resolution.md).

35. **Active sends resume only in the same browser tab.** The page keeps the ids of running sends in sessionStorage and polls them again after a reload. Another tab, another agent, or a new session does not see a running send until it finishes (the pile then shows it as sent). Fix: return active send ids with the queue view.
36. **Leaving the page during the 10-second undo window cancels the send.** By design: a customer message never goes out from a page the agent left. The countdown says so, and opening a request during it is stopped. Trigger: closing the tab or navigating Jira by other means during the countdown.
37. **Rapid double ticks of the same request are not serialized.** Each tick is sent at once; ticks on different requests are independent and a refusal undoes only its own tick, but two quick toggles of one request can arrive at the server out of order. The reload 1.2 s after the last tick shows the server's answer.
38. **"Open Pileup" uses the router's module target.** Whether `router.navigate({ target: 'module', moduleKey: 'pileup-queue' })` reaches a JSM queue page is unverified until a live test. On failure the panel tells the agent to open it from the project sidebar (Queues, then Pileup).
39. **The bounded-view notice is detected by comparing `source.note` with the usual text.** Any other core note is shown at the top of the page. A dedicated field (e.g. `truncated: { oneOffs, descriptions }`) would make this exact.
40. **"Refresh queue" on the unread banner reloads the view; it does not retry reading.** There is no resolver to retry ingestion of an unread request.
41. **The portal reads "handled on its own" while storage is still being set up.** `getRequestStatus` returns the empty status during setup, which the page cannot tell apart from a one-off. Answers refused for setup do say "still getting ready".
42. **Some live-only paths have no drive check.** Out-of-order reloads and the persistent refresh-error notice (App.tsx), status-poll scheduling and backoff, server-side recipient counts after a fold or pull-out, and the panel's "member missing from a capped pile" state run only against a Jira backend. They were verified by reading the code. Two `r3:` checks (lost send response, half-hour time zone) use preview switches added in round 3 and so cannot fail on the earlier build.
