# Pileup core: tuning log (dev set only)

Rules: tuned on `data/dev` only, never on holdout. Every change is a general rule an ops lead could defend; none names an invented client, order, site or group. Each row is a full rerun of `npx tsx eval/run.ts --set dev --method core` (cached LLM calls are reused where the prompt did not change). Snapshots: `eval/results/dev-core-<step>.{json,md}`.

Metrics: B-cubed P / R / F1, pairwise recall, groups recovered (of 9), false merges, one-off purity, missed-join tickets.

## Reference points (v0, design as written: JOIN 5, ASK 3)

| method | B3 P | B3 R | B3 F1 | pair R | groups | false merges | one-off purity | missed |
|---|---|---|---|---|---|---|---|---|
| baseline (rules only) | 94.2 | 51.9 | 66.9 | 1.1 | 0/9 | 8 (6 severe) | 97.1 | 70 |
| core v0 | 100.0 | 73.1 | 84.5 | 35.9 | 3/9 | 0 | 100.0 | 32 |
| core v0, stripped | 100.0 | 72.1 | 83.8 | 35.0 | 2/9 | 0 | 100.0 | 33 |
| twin (one Opus call) | 100.0 | 100.0 | 100.0 | 100.0 | 9/9 | 0 | 100.0 | 0 |

v0 error classes (from `dev-core-v0.md`):
1. The adjudicator answers "unsure" on strong matches (same carrier, country, system, kind of failure, same day) because the ticket does not repeat the error code. Most of the GLS-Germany pile split into 7+4+3+2+2+... this way.
2. Error-signature vetoes on paraphrases: `http_5xx` vs `timeout` for one outage; invented names (`parcel_list_invalid`, `sender_identifier_required`) vs canonical ones.
3. `individual_cause_likely` set on real pile members that mention one order; the -3 sinks them.
4. Vague follow-ups ("Re: <order>", "still waiting") quote an order already in a cluster, but the design has no order-reference evidence; same-org follow-up evidence also points at the org's unrelated one-offs.
5. Carrier mentioned in passing (a print-server outage where each ticket names the carrier of the labels it was printing) triggers the carrier veto.
6. Singletons of a specific symptom (notification, printing) with no carrier score 2, below ASK, and never reach the adjudicator.

## Changes

| step | change (general rule) | B3 P | B3 R | B3 F1 | pair R | groups | false merges | purity | missed |
|---|---|---|---|---|---|---|---|---|---|
| v0 | design as written | 100.0 | 73.1 | 84.5 | 35.9 | 3/9 | 0 | 100.0 | 32 |
| t1 | 5xx and timeout are one error class ("unavailable"); only canonical errors veto, invented snake_case names never veto (they still add evidence on exact match) | 100.0 | 73.7 | 84.8 | 37.9 | 3/9 | 0 | 100.0 | 30 |
| t2 | New evidence: the ticket quotes an order/shipment reference already quoted by a cluster member (+3, within 7 days); such a ticket counts as a continuation for the one-off veto and for the closed-window rule, like a follow-up | 100.0 | 75.9 | 86.3 | 42.1 | 3/9 | 0 | 100.0 | 29 |
| t3 | Adjudicator prompt: outages hit many clients; customers describe the same failure in different words, with or without a code; judge on carrier, country, system, kind of failure and timing; "unsure" only for near-empty or conflicting tickets | 100.0 | 81.0 | 89.5 | 61.0 | 3/9 | 0 | 100.0 | 20 |
| t4 | Signature prompt: `carrier` only when the carrier is part of the failure, null when mentioned in passing; `individual_cause_likely` not set just because one order is mentioned (customers report one order of a wider outage) | 100.0 | 84.7 | 91.7 | 69.8 | 6/9 | 0 | 100.0 | 16 |
| t5 | Signature prompt: a device that simply stops working is not individual (one shared server can stop many sites' devices); only a local fault the customer has already found is | 100.0 | 83.2 | 90.9 | 66.2 | 4/9 | 0 | 100.0 | 17 |
| t6a | ASK 3 -> 2.5 | 100.0 | 83.2 | 90.9 | 66.2 | 4/9 | 0 | 100.0 | 17 |
| t6 | ASK 3 -> 1.5: a specific symptom plus the same system (score 2) now reaches the adjudicator; with decay, ASK 3 meant carrier+country (3 - decay) never did. Kept. | 100.0 | 86.4 | 92.7 | 68.5 | 5/9 | 0 | 100.0 | 13 |

Note on t5: the printing tickets lost their wrong `individual` flag as intended, but recall moved -1.5 because every signature was re-extracted and Haiku through the CLI is not deterministic (the CLI has no temperature flag; see the report). T-124 lost `stock_sync_failed`, T-055 flipped. Run-to-run noise on a full re-extraction is about +-1.5 points of B-cubed recall, so small deltas after a prompt change are not signal.
| t7 | Adjudicator sees why it was asked (`asked_because`) and, in a cluster of more than 8, the members from the same org or with the same order first; prompt adds: customers rarely know which system failed ("order blocked" is compatible with a label failure, do not reject on the extracted system alone); for print/stock/import/notification failures the carrier is incidental; server-side errors (spooler, disk, database, queue) are shared causes; a follow-up about the same problem as the earlier member from that org or order is a yes. ASK 1.5 is now the default. | 98.8 | 96.3 | 97.6 | 89.5 | 8/9 | **1** (T-019 into the Shopify pile) | 100.0 | 3 |
| t8 | Two engine rules. (a) Carrier and country are ignored, for vetoes and evidence, when either side is a print, intake, stock, notification or access failure. (b) A follow-up tied to a cluster only by its org (no shared order, no specific field) is not linked when the org has two or more open threads; the decision carries a `note` for the UI. (b) removes the t7 false merge. | 100.0 | 94.0 | 96.9 | 81.3 | 9/9 | 0 | 100.0 | 5 |
| t9 | Order references found by rule in the subject and body (letters then 3+ digits, or #1234) are added to the model's `order_refs`: the model sometimes drops a reference that appears only in the subject line ("LV-xxxx again"). | 100.0 | 95.2 | 97.5 | 85.5 | 9/9 | 0 | 100.0 | 4 |
| t10 | Printing is carrier-blind only against another printing failure; a printing ticket against a label-failure pile keeps its carrier and country as evidence (a label that was never generated also "does not print"). Same metrics; T-032 is now asked instead of scored out, and the adjudicator says no. Kept as the more defensible rule. | 100.0 | 95.2 | 97.5 | 85.5 | 9/9 | 0 | 100.0 | 4 |
| t11 | A one-off is one person's problem: the one-off vetoes are lifted only for a follow-up from the same requester (email) or a ticket quoting the same order, not for a colleague from the same org; a cluster whose members are all `individual_cause_likely` gets the same protection. Found on a cold-cache repeat (rep2), where a colleague's vague follow-up joined an access request. Same numbers on the main cache. | 100.0 | 95.2 | 97.5 | 85.5 | 9/9 | 0 | 100.0 | 4 |

## Final (frozen candidate for the lead's holdout run): JOIN 5, ASK 1.5

| method | variant | B3 P | B3 R | B3 F1 | pair P / R | groups | cross-cause merges | one-offs attached | missed |
|---|---|---|---|---|---|---|---|---|---|
| baseline | normal | 94.3 | 53.0 | 67.9 | 55.6 / 2.9 | 0/9 | 5 (5 severe) | 2.9% | 66 |
| baseline | stripped | 94.3 | 53.0 | 67.9 | 55.6 / 2.9 | 0/9 | 5 (5 severe) | 2.9% | 66 |
| core | normal | 100.0 | 95.2 | 97.5 | 100.0 / 85.5 | 9/9 | 0 | 0.0% | 4 |
| core | stripped | 100.0 | 94.3 | 97.1 | 100.0 / 85.1 | 8/9 | 0 | 0.0% | 5 |
| twin | normal | 100.0 | 100.0 | 100.0 | 100.0 / 100.0 | 9/9 | 0 | 0.0% | 0 |
| twin | stripped | 100.0 | 100.0 | 100.0 | 100.0 / 100.0 | 9/9 | 0 | 0.0% | 0 |

Cold-cache repeats of core (every signature and adjudication re-drawn from Haiku; `--cache rep1|rep2`), final code:

| run | B3 P | B3 R | B3 F1 | groups | false merges | one-off purity |
|---|---|---|---|---|---|---|
| main cache | 100.0 | 95.2 | 97.5 | 9/9 | 0 | 100.0 |
| rep1 | 100.0 | 93.3 | 96.5 | 8/9 | 0 | 100.0 |
| rep2 | 100.0 | 93.4 | 96.6 | 7/9 | 0 | 100.0 |

So expect B-cubed F1 about 96.5 to 97.5 on dev from a cold run, not a fixed 97.5. Before t11, rep2 had one false merge (a colleague's vague follow-up into an access request, after the ticket it followed failed extraction twice and was marked needs_look).

Stripped variant: `eval/strip.ts` removes status codes, status phrases, machine error codes, JSON error blocks, pasted log lines and quoted error messages. Only 5 of 150 dev tickets contain any of these (the dev set is already written mostly without codes), so stripped vs normal measures little here. The one loss (T-140) is the stripper removing a quoted status text that was the ticket's only clue.

Remaining errors on the main cache (all misses, no merges):
- T-032 + T-044 (GLS Germany pile): "the printer spins, I changed the roll" reads as a local printer fault; the adjudicator says no, and its follow-up T-044 follows it into a pair.
- T-050 (GLS Germany pile): "pas eu le papier" (did not get the label) is read as "out of paper"; flagged individual. Its org has two open threads, so the follow-up is not linked by org alone (by design).
- T-055 (Colissimo US pile): extracted as `how_to` ("I don't see which box it wants"), so the one-off veto applies.
- Stripped only, T-140 (PrestaShop pile): see above.
