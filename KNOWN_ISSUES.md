# Known issues

Left open after hardening round 1 (review/r1-resolution.md). Each item gives the reason it is open and what a user
would see.

## To verify on the first live deploy

1. **Public comments go through the platform comment API.** Updates are posted with `POST /rest/api/3/issue/{key}/comment`, so the delivery reference can ride on the comment as an entity property. JSM treats an API comment as public unless it carries `sd.public.comment` with `internal: true`. This is documented behavior, but no live site has confirmed it yet. Impact if wrong: customers do not see updates. Check the first send in the portal.
2. **Jira permission keys and limits.** `SERVICEDESK_AGENT` (agent check) and `POST /rest/api/3/permissions/check` (batches of 500 issue ids as the user) are assumed. Every failure counts as no access, so if either is off, agents see an empty queue or are refused.
3. **asUser in the customer portal.** `answerRequestStatus` posts the customer's comment with `asUser()` from the portal function. If Forge refuses `asUser` for unlicensed portal customers, the answer is still recorded and `posted: false` comes back.
4. **The incident token is found through the `jira:entityProperty` index.** After a create whose response was lost, Pileup waits 10 minutes for the index before it creates again (with the same token). If indexing takes longer than that, a second incident is possible. Both incidents carry the same token, so the duplicate is detectable.
5. **New scope `manage:servicedesk-customer`.** Only `GET /rest/servicedeskapi/organization?accountId=` uses it (an experimental endpoint), but the consent screen shows a scope that could manage customers. Admins re-consent on upgrade.

## Accepted residual risks

6. **In-flight deliveries.** A delivery claimed before a pull-out still posts once, because its POST is already under way. Every unclaimed delivery is cancelled.
7. **Delivery lease.** A second owner can claim a delivery only after its 10-minute lease ends. Forge's 180 s outbound limit makes a longer POST impossible.
8. **The engine lock is held during adjudication.** An ingest keeps the project lock through its adjudication calls (up to two model calls). A UI action that waits more than 10 seconds gets "Pileup is updating its piles. Try again in a minute." Reconcile passes no longer hold the lock during their model call.
9. **More proposals wait for an agent.** On top of the code rules, any proposal whose piles changed while the model was thinking, or from a pass that resumed after a crash, is held. On a busy desk, more passes end with pending proposals.
10. **Late tickets are not replayed.** A ticket processed after later ones is scored against the members that existed at its creation time. Tickets after it are not regrouped; the next reconcile pass can propose that.
11. **References are told apart by shape.** A digits-only reference is per customer; a reference with letters matches across customers. A shop's own lettered number (for example "SO-1001") can still tie two customers together. Nothing verifies that a reference is a real tracking number.
12. **The prompt is bounded by characters, not tokens** (600k characters, about 150k tokens). A window over the limit even without descriptions fails the pass with "the review window is too large". There is no partial window.

## Not done in this round

13. **Records stay keyed by issue key.** Issue ids are stored and used for permission checks and delete or move lookups, but every table's primary key is still the issue key. A request moved into the project from elsewhere is not ingested. A moved request leaves Pileup through the update event; if that event is lost, its stale copy stays until someone acts on it (then the consumer's re-read cancels its delivery).
14. **The queue still reads the whole 30-day window per call** (paged in SQL). Very large desks rely on `boundView`, which drops descriptions, then the oldest one-offs, with a note. The UI has no server-side paging.
15. **The seeder cannot set a replay id before ingestion.** The JSM create-request API cannot set issue properties. Mitigations: in demo mode, ingest waits up to 3 minutes for the marker, and orphan adoption requires the seeder's own account as creator.
16. **Merges of folded or sent piles are refused, not merged.** History is never lost. An agent pulls requests out instead.
17. **A customer's "moving" counts as verification**, like an agent's. Product decision for the lead.
18. **Old tables are left in place.** `verifications` (old rows are not migrated, pre-launch) and the `tickets_since_pass` column are unused. Done journal headers are never pruned (small rows).
