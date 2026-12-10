# dev-tiered-sonnet-on-baseline-every25

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.3419 fresh, $0.3419 including cached (6 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 100.0 / **100.0** |
| pairwise P / R | 100.0 / 100.0 |
| groups recovered | 9 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 0 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 100.0 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 100.0 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 100.0 | 100.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 25): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (0)

## Reconcile passes (claude-sonnet-5-5)

6 passes, 78706 input and 7061 output tokens in total; CLI cost $0.3419 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T08:57 | 25 | 22 | 5936 | 973 | 0.0262 | 3 | 3 | 0 |
| 2 | 12-03T16:02 | 50 | 29 | 9263 | 1518 | 0.0450 | 9 | 8 | 1 |
| 3 | 12-05T10:53 | 75 | 38 | 12841 | 1188 | 0.0560 | 5 | 5 | 0 |
| 4 | 12-07T08:22 | 100 | 47 | 16197 | 1142 | 0.0690 | 4 | 4 | 0 |
| 5 | 12-09T06:57 | 106 | 60 | 17401 | 1198 | 0.0743 | 4 | 4 | 0 |
| 6 | 12-10T15:58 | 101 | 70 | 17068 | 1042 | 0.0714 | 3 | 3 | 0 |

Projection at Forge prices, a pass every 25 tickets over a full 7-day window: input ≈ 2244 + 142.8 × tickets, output ≈ 1206 + -0.38 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 0.28 | 9239 | 1187 | 0.030 | 0.008 |
| 50 | 350 | 2.00 | 52212 | 1072 | 0.115 | 0.230 |
| 200 | 1400 | 8.00 | 202119 | 670 | 0.411 | 3.288 |

## Every proposal

- pass 1 **applied** new_cluster T-017[G-gls-it-events], T-025[G-gls-it-events]: GLS Italy tracking not updating: parcels delivered or at Bologna depot still show as only announced on our order page. This is not the Germany label fault. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 1 **applied** merge C1 + C5 + C3 + C15 + C8 + C16 + C11 + C12 + C14 + C18 + C20: Same GLS Germany label failure since 1 Dec: parcels to German addresses can't get a label or be closed, at several sites, while other destinations print fine. (evidence T-001[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-008[G-gls-de-labels], T-012[G-gls-de-labels], T-013[G-gls-de-labels], T-015[G-gls-de-labels], T-021[G-gls-de-labels])
- pass 1 **applied** merge C6 + C2 + C10 + C19: Same Shopify order import break: orders paid in the shop never reach the warehouse, at three customers since 1 Dec. (evidence T-002[G-shopify-orders], T-011[G-shopify-orders], T-006[G-shopify-orders], T-018[G-shopify-orders], T-022[G-shopify-orders])
- pass 2 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events] -> C23: Not a German label failure: GLS parcels to Italy are delivered or collected, but our tracking page still shows them as only announced. (evidence T-041[G-gls-it-events], T-047[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** move T-036[G-gls-it-events] -> C23: Same GLS Italy tracking fault: GLS has scanned the parcel in Italy, but our tracking link is stuck at step one. (evidence T-036[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** move T-034[G-gls-de-labels] -> C1: GLS parcel to Berlin gets no label. This is the German label outage, not the Italian tracking fault. (evidence T-034[G-gls-de-labels], T-021[G-gls-de-labels], T-001[G-gls-de-labels])
- pass 2 **rejected** merge C1 + C30: GLS parcel to Ulm hangs with no label or tracking number, the same as the German label outage; T-044 is its follow-up. (evidence T-032[G-gls-de-labels], T-044[G-gls-de-labels], T-021[G-gls-de-labels], T-008[G-gls-de-labels]) — conflict: a ticket in these clusters was already changed in this pass
- pass 2 **applied** move T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-039[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels] -> C1: Same GLS Germany label outage: no label comes out for German parcels (timeouts, blank results, no PDF). (evidence T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-039[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels], T-001[G-gls-de-labels], T-013[G-gls-de-labels])
- pass 2 **applied** move T-042[G-gls-de-labels] -> C1: Says it is the same as FB-4829, a blocked GLS Germany order, and the German cart is piling up. (evidence T-042[G-gls-de-labels], T-013[G-gls-de-labels])
- pass 2 **applied** move T-026[G-gls-de-labels] -> C1: Follow-up on VP-5984, the GLS Leipzig order still without a label. (evidence T-026[G-gls-de-labels], T-012[G-gls-de-labels])
- pass 2 **applied** move T-027[G-shopify-orders], T-031[G-shopify-orders] -> C2: Same Shopify import failure: orders paid in the shop never reach the warehouse pick list. (evidence T-027[G-shopify-orders], T-031[G-shopify-orders], T-002[G-shopify-orders], T-022[G-shopify-orders])
- pass 2 **applied** new_cluster T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp]: Colissimo labels to the USA with duties prepaid fail at the customs step at two sites the same morning. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 3 **applied** merge C1 + C30 + C46 + C52: Same GLS Germany label failure: parcels for Germany (incl. Ulm) get no label or tracking number, some with 'Service Unavailable'. (evidence T-001[G-gls-de-labels], T-013[G-gls-de-labels], T-032[G-gls-de-labels], T-052[G-gls-de-labels], T-058[G-gls-de-labels])
- pass 3 **applied** merge C23 + C50 + C45 + C62: Same GLS Italy tracking fault: GLS shows parcels moving or delivered, but our tracking page stays at 'announced'. (evidence T-025[G-gls-it-events], T-036[G-gls-it-events], T-051[G-gls-it-events], T-056[G-gls-it-events], T-073[G-gls-it-events])
- pass 3 **applied** merge C44 + C49 + C54 + C57: Same Colissimo US duty-paid problem: labels are rejected at the customs step, with one screen showing 'sender identifier required'. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp], T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-066[G-colissimo-us-ddp])
- pass 3 **applied** split T-065[one-off]: One-off typo in a recipient's phone number on a DPD delivery, not a label failure. (evidence T-065[one-off], T-053[G-dpd-parcel-count]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 3 **applied** merge C47 + C55 + C59 + C64: Same DPD multi-parcel label failure: shipments of 11 to 16 cartons produce no labels, while small shipments go through. (evidence T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count], T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 4 **applied** move T-092[G-gls-it-events] -> C23: Same GLS Italy tracking freeze: parcel arrived in Trieste but our order page still shows only 'announced'. (evidence T-092[G-gls-it-events], T-056[G-gls-it-events], T-036[G-gls-it-events])
- pass 4 **applied** move T-076[G-colissimo-us-ddp], T-083[G-colissimo-us-ddp] -> C44: Same Colissimo US duty-paid failure: label refused on the sender customs details, while other terms or destinations go through. (evidence T-076[G-colissimo-us-ddp], T-083[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 4 **applied** move T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count] -> C47: Same DPD large-shipment failure: labels won't generate for consignments of 13 and 18 cartons, while smaller ones print. (evidence T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 4 **applied** new_cluster T-097[G-brumel-print], T-100[G-brumel-print]: Printing stuck at Quai Brumel this morning on two stations: the PDFs open but print jobs never come out, so it looks like a site printing fault rather than a carrier one. (evidence T-097[G-brumel-print], T-100[G-brumel-print]) WARN carriers differ (GLS vs DPD)
- pass 5 **applied** move T-105[G-brumel-print] -> C86: Not the Colissimo US customs block: the label exists and opens, but print jobs sit waiting at Quai Brumel benches B and D, like the other Brumel printing tickets. (evidence T-105[G-brumel-print], T-097[G-brumel-print], T-109[G-brumel-print], T-100[G-brumel-print]) WARN carriers differ (GLS vs Colissimo)
- pass 5 **applied** move T-114[G-brumel-print] -> C86: Same Quai Brumel print fault: document exists but nothing prints at station A, and the error says the print spool has no space left. (evidence T-114[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print])
- pass 5 **applied** move T-102[G-dpd-parcel-count] -> C47: Same DPD large-shipment label failure: the 10-carton consignment printed but the 11-carton one to the same branch failed. (evidence T-102[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 5 **applied** merge C95 + C100 + C103 + C107: Dispatch emails are not reaching buyers or test addresses at several customers since 8 December, while order receipts and invoices still arrive. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail], T-123[G-dispatch-mail])
- pass 6 **applied** new_cluster T-124[G-shopify-stock], T-127[G-shopify-stock], T-132[G-shopify-stock], T-136[G-shopify-stock], T-142[G-shopify-stock]: Stock quantities stopped updating from the WMS to Shopify around Tuesday night: shops show old stock and oversell, while orders still come in (unlike the earlier missing-order tickets in C2). (evidence T-127[G-shopify-stock], T-124[G-shopify-stock], T-132[G-shopify-stock], T-136[G-shopify-stock], T-142[G-shopify-stock])
- pass 6 **applied** new_cluster T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment]: PrestaShop orders paid in the shop arrive in the WMS as awaiting payment and can't be picked, since this morning at two sites. (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
- pass 6 **applied** move T-129[G-dispatch-mail] -> C95: Follow-up on VP-6321: the dispatch notification email still doesn't arrive, same email outage. (evidence T-129[G-dispatch-mail], T-116[G-dispatch-mail])
