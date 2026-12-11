# Round 3 resolution (review/r3-backend-codex.md)

Verdicts: 23 CONFIRMED, 1 PARTLY, 0 NOT A BUG. All 3 P0s and 18 of the 21 P1 and P2 findings are fixed. Deferred: #7 (a narrow window), #24 (demo seeder), and the instant-tier half of #14, which the evals measure and which must stay as it is.

Tests: the "r3" sections of `test/forge/hardening.test.ts` (forge r3) and `test/hardening-r2-core.test.ts` (core r3), plus "migrations on a fresh install and on an upgrade" in `test/forge/units.test.ts`.

All 23 failed on the round-2 source (HEAD). On that source every forge test first fails at setup, because the faithful fake rejects v048 (that is P0 #1). With only the v048 statement patched into the old copy, all 18 forge r3 tests still fail on their own assertions.

The fake SQL now behaves like TiDB in two more ways:
- It rejects an ambiguous unqualified column in `INSERT … SELECT … ON DUPLICATE KEY UPDATE`.
- It accepts `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`, which the MySQL parser cannot read; it validates the rest of the statement and applies the existence check itself.

| # | Verdict | Fix (or reason) | Test |
|---|---|---|---|
| 1 | CONFIRMED | v048 rewritten as an idempotent, fully qualified copy (`INSERT … SELECT v.… FROM verifications v WHERE NOT EXISTS (…)`), same name. On TiDB the old text never succeeded, so it was never recorded. Tested on an empty schema, on a round-1 schema holding a verification, and replayed a second time. | units "every migration runs against an empty schema…", "…round-1 schema…", "the fake rejects an ambiguous column…" |
| 2 | CONFIRMED | After a successful claim, the sender re-reads the row it now owns and works only from it (`getDelivery`): attempts, POST marker, comment id. | forge r3 "#2" |
| 3 | CONFIRMED | Planning compares every recipient's live issue id and reporter with the copy the draft was built from. On any difference the plan is refused ("changed in Jira…; review again") and a refresh is queued. Delivery compares the reporter including null. A plan without an approval snapshot fails closed (cancelled, "send the update again"). | forge r3 "#3" (2) |
| 4 | CONFIRMED | An edit of summary or description drops the signature at once, so no order, gist or quote from the old text is shown, and extracts it again. The grouping stays as it is. A reporter change re-reads the reporter's JSM organizations. | forge r3 "#4 … editing the text…" |
| 5 | CONFIRMED | The comment id is stored on the delivery before confirmation, and only JSM's `public: true` marks it posted. An unanswered check is retried without another POST and ends `unknown` after the last attempt. A comment found by recovery is confirmed the same way. | forge r3 "#5" |
| 6 | CONFIRMED | The plan snapshots every link endpoint (issue id, security level). A link is made only if the endpoint is unchanged, still in the pile, and its delivery was not cancelled. Old plans without snapshots link nothing. | forge r3 "#6 #21 … security change…" |
| 7 | CONFIRMED | Deferred (KNOWN_ISSUES 30): participants and organization sharing are not in the approval snapshot. A narrow window (between approval and the POST), and each check would cost two more JSM reads per recipient. | — |
| 8 | CONFIRMED | `sendUpdate` takes an optional `audience` (the request ids the agent reviewed); a recipient outside it refuses the send. The incident title is fixed at planning from what the agent sees (`send_plans.title`), never built later from all members. | forge r3 "#8" |
| 9 | CONFIRMED | The portal answer checks Jira (issue id and current reporter, as the app) before writing anything; a former reporter is refused. | forge r3 "#9 #10 … former reporter…" |
| 10 | CONFIRMED | Every answer, in an incident or not, records its submission and whether its comment was posted, in the same journal entry as the verification (`kv answer:<key>`). Dedupe applies only to a posted answer (same `submissionId`, or same answer within 10 minutes), so a failed comment is retried. New optional `submissionId`. The window between the POST and the commit remains (KNOWN_ISSUES 31). | forge r3 "#9 #10 … failed comment…" |
| 11 | CONFIRMED | Undo or unfold of a fold is allowed when no send is running and the ledger shows no delivery other than cancelled or failed. A first send that failed before posting no longer locks the pile, so a new parent can be named. | forge r3 "#11 … does not lock the fold" |
| 12 | CONFIRMED | `isPile`: two visible requests, or a folded incident with at least one. A pulled-down incident stays listed, sendable, clearable and unfoldable. | forge r3 "#12 … one request stays a pile" |
| 13 | CONFIRMED | A move also checks the incoming tickets pairwise for conflicts. | core r3 "#13" |
| 14 | PARTLY | Rovo tool results now carry only validated fields: no quotes, no gists, no stored explanations. Not changed: an adjudicated join in the instant tier (carrier plus symptom in the ask band, then a model "yes"). That is the measured design behind the eval numbers; gating it would change grouping. It is bounded by the vetoes, and the reconcile rules review it afterwards (KNOWN_ISSUES 32). | forge r3 "#14 Rovo answers carry no customer-written text" |
| 15 | CONFIRMED | A model reference the text supports only by its number, and that would read as a global format, is stored as the bare number (local, customer-scoped). Others keep their form (already customer-scoped), so the dev signatures and cached prompts are unchanged. | core r3 "#15" |
| 16 | CONFIRMED | Any issue key in a proposal's stored warnings is authorized together with the ids it names and the members of its piles. | forge r3 "#16" |
| 17 | CONFIRMED | Status text is built per caller: errors from their own requests' outcomes, link failures counted over their requests, and the incident key replaced by "the incident" unless they can open it. The plan-time "cannot open" error no longer names the key. | forge r3 "#17" |
| 18 | CONFIRMED | Withdrawing a verification clears `cleared_ms` in the same entry, and so does any request joining a cluster (journal). | forge r3 "#18" |
| 19 | CONFIRMED | A Rovo proposal stores the core warnings when recorded. Acceptance recomputes them: a warning the agent was not shown is added, and the proposal stays pending ("new warnings … accept again"). Reconcile proposals get the same check. | forge r3 "#19" |
| 20 | CONFIRMED | Every DDL is replay-safe (`IF NOT EXISTS` on CREATE TABLE, ADD COLUMN, CREATE INDEX). UI and Rovo calls never run migrations: `schemaReady()` reads the runner's list once and answers "still setting up". Only background functions (install consumer, sweep, worker) migrate. | units "a UI call never runs DDL…", "…a second run is a no-op", "…runs again safely" |
| 21 | CONFIRMED | Pileup records the id of each link it creates (`tickets.linked_link_id`) and deletes that link when the request is pulled out. Links made by others are left alone. | forge r3 "#6 #21 … pulling a request out…" |
| 22 | CONFIRMED | One membership query for all proposals' clusters, then one batched permission check. | covered by the listProposals tests (no behavior change) |
| 23 | CONFIRMED | `boundView` trims `unreadDemo` and caps per-pile evidence. It measures again after adding its note, then drops the oldest piles until the response fits. | forge r3 "#23" |
| 24 | CONFIRMED | Deferred (KNOWN_ISSUES 33): a demo-seeder resume with `--limit`, operator tooling. | — |

Contract changes (additive): `sendUpdate.audience?: string[]`, `answerRequestStatus.submissionId?: string`. Two migrations: v049 `send_plans.title`, v050 `tickets.linked_link_id`. v048's text changed under the same name.
