# dev-tiered-sonnet-on-baseline-every25

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.3485 fresh, $0.3485 including cached (6 fresh calls, 0 cached; failed calls cost $0.0000).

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

6 passes, 78069 input and 7475 output tokens in total; CLI cost $0.3485 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T08:57 | 25 | 22 | 5891 | 1072 | 0.0311 | 3 | 3 | 0 |
| 2 | 12-03T16:02 | 50 | 29 | 9218 | 1240 | 0.0422 | 6 | 5 | 1 |
| 3 | 12-05T10:53 | 75 | 38 | 12765 | 1299 | 0.0570 | 6 | 5 | 1 |
| 4 | 12-07T08:22 | 100 | 51 | 16216 | 1269 | 0.0705 | 5 | 4 | 1 |
| 5 | 12-09T06:57 | 106 | 65 | 17243 | 1269 | 0.0746 | 4 | 4 | 0 |
| 6 | 12-10T15:58 | 101 | 70 | 16736 | 1326 | 0.0731 | 3 | 3 | 0 |

Projection at Forge prices, a pass every 25 tickets over a full 7-day window: input ≈ 2264 + 141.1 × tickets, output ≈ 1073 + 2.27 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 0.28 | 9178 | 1184 | 0.030 | 0.008 |
| 50 | 350 | 2.00 | 51651 | 1868 | 0.122 | 0.244 |
| 200 | 1400 | 8.00 | 199813 | 4253 | 0.442 | 3.537 |

## Every proposal

- pass 1 **applied** new_cluster T-017[G-gls-it-events], T-025[G-gls-it-events]: GLS Italy tracking not updating: parcels are delivered or at depot on the GLS site, but our order page still shows announced / pre-advice (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 1 **applied** merge C1 + C5 + C3 + C15 + C8 + C16 + C11 + C12 + C14 + C18 + C20: Same GLS Germany label outage: parcels to German addresses can't get a label or be closed, at several sites since 1 Dec morning (the Italy tracking ticket T-017 is handled separately) (evidence T-001[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-008[G-gls-de-labels], T-012[G-gls-de-labels], T-013[G-gls-de-labels], T-015[G-gls-de-labels], T-021[G-gls-de-labels])
- pass 1 **applied** merge C6 + C2 + C10 + C19: Same Shopify order import failure: paid shop orders never reach the warehouse screen, at three customers since 1 Dec (evidence T-002[G-shopify-orders], T-006[G-shopify-orders], T-011[G-shopify-orders], T-018[G-shopify-orders], T-022[G-shopify-orders])
- pass 2 **applied** merge C1 + C24 + C26 + C28 + C30 + C35 + C37 + C41 + C43: Same GLS Germany label outage: parcels to German addresses get no label or tracking number at several sites since Monday morning, including follow-ups on blocked orders (evidence T-001[G-gls-de-labels], T-012[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels], T-039[G-gls-de-labels], T-042[G-gls-de-labels])
- pass 2 **applied** move T-034[G-gls-de-labels] -> C1: Berlin GLS parcel with no label to stick on: this is the Germany label outage, not the Italy tracking problem (evidence T-034[G-gls-de-labels], T-021[G-gls-de-labels], T-005[G-gls-de-labels])
- pass 2 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events] -> C23: GLS parcels to Italy (Turin, Pisa) are delivered but our tracking page is stuck: a tracking update fault, not the German label outage (evidence T-041[G-gls-it-events], T-047[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **rejected** merge C23 + C32: Same GLS Italy tracking fault: GLS shows scans or delivery while our tracking link stays at the first step (evidence T-017[G-gls-it-events], T-025[G-gls-it-events], T-036[G-gls-it-events]) — conflict: a ticket in these clusters was already changed in this pass
- pass 2 **applied** merge C2 + C25 + C29: Same Shopify import break: paid shop orders have not reached the warehouse since about 07:30 on Tuesday, at several customers (evidence T-002[G-shopify-orders], T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders])
- pass 2 **applied** new_cluster T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp]: Colissimo parcels to the US with duties prepaid fail at the customs step, so no label comes out, at two sites the same morning (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 3 **applied** merge C1 + C46 + C52: Same GLS Germany label failure: parcels to DE get no label, one with the same 'Service Unavailable' (503) message (evidence T-052[G-gls-de-labels], T-058[G-gls-de-labels], T-013[G-gls-de-labels], T-039[G-gls-de-labels])
- pass 3 **applied** move T-064[G-gls-it-events] -> C23: This is a Milan parcel collected at the relay but still shown as in preparation: GLS Italy tracking, not German labels (evidence T-064[G-gls-it-events], T-041[G-gls-it-events], T-047[G-gls-it-events])
- pass 3 **rejected** merge C23 + C50 + C32 + C45 + C62: Same GLS Italy tracking failure: GLS shows scans or delivery, but our customer tracking page stays at 'announced' (evidence T-017[G-gls-it-events], T-025[G-gls-it-events], T-051[G-gls-it-events], T-056[G-gls-it-events], T-036[G-gls-it-events], T-073[G-gls-it-events]) — conflict: a ticket in these clusters was already changed in this pass
- pass 3 **applied** split T-065[one-off]: One-off typo in a recipient phone number to pass to the DPD driver, not a label failure (evidence T-065[one-off], T-053[G-dpd-parcel-count]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 3 **applied** merge C47 + C55 + C59 + C64: Same DPD problem: labels fail for large multi-carton shipments (11 to 16 parcels) while small ones go through (evidence T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count], T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 3 **applied** merge C44 + C49 + C54 + C57: Same Colissimo US customs problem: duty-paid parcels to the USA get no label, with a sender identifier requested (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp], T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-066[G-colissimo-us-ddp])
- pass 4 **applied** move T-078[G-gls-it-events] -> C23: This is an Italian delivery (Genoa) whose tracking is stuck on our side while GLS shows it out for delivery, not the Germany label outage. (evidence T-078[G-gls-it-events], T-017[G-gls-it-events], T-047[G-gls-it-events])
- pass 4 **rejected** merge C23 + C32 + C50 + C45 + C62 + C78: Same GLS Italy tracking failure: GLS shows parcels moving or delivered, but our tracking page stays at 'announced'. (evidence T-017[G-gls-it-events], T-036[G-gls-it-events], T-056[G-gls-it-events], T-051[G-gls-it-events], T-073[G-gls-it-events], T-092[G-gls-it-events]) — conflict: a ticket in these clusters was already changed in this pass
- pass 4 **applied** merge C44 + C66 + C71: Same Colissimo US duties-paid problem: labels are refused on the sender customs ID. (evidence T-061[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp], T-083[G-colissimo-us-ddp])
- pass 4 **applied** merge C47 + C72 + C75: Same DPD fault: large multi-carton shipments to one address get no labels, while small ones print. (evidence T-053[G-dpd-parcel-count], T-075[G-dpd-parcel-count], T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 4 **applied** merge C82 + C85: Printing stuck at Quai Brumel this morning on two packing stations: the PDFs exist but nothing comes out of the printer. (evidence T-097[G-brumel-print], T-100[G-brumel-print]) WARN carriers differ (GLS vs DPD)
- pass 5 **applied** merge C23 + C32 + C50 + C45 + C62 + C78: Same GLS Italy tracking fault: GLS shows parcels moving or delivered, but our order page and buyer link stay at 'announced'. (evidence T-025[G-gls-it-events], T-036[G-gls-it-events], T-056[G-gls-it-events], T-051[G-gls-it-events], T-073[G-gls-it-events], T-092[G-gls-it-events])
- pass 5 **applied** move T-105[G-brumel-print], T-114[G-brumel-print] -> C82: Same Quai Brumel print queue fault: labels and slips exist but won't print at the site's stations; one station reports 'spool: no space left'. (evidence T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print], T-114[G-brumel-print]) WARN carriers differ (GLS vs Colissimo)
- pass 5 **applied** move T-102[G-dpd-parcel-count] -> C47: Same DPD multi-parcel label failure: the 11-carton shipment fails while the 10-carton one prints. (evidence T-102[G-dpd-parcel-count], T-069[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 5 **applied** merge C94 + C99 + C102 + C106: Same dispatch email outage since 8 Dec: orders ship but buyers get no 'on its way' email, while purchase receipts and invoices still arrive. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail], T-123[G-dispatch-mail])
- pass 6 **applied** new_cluster T-124[G-shopify-stock], T-127[G-shopify-stock], T-132[G-shopify-stock], T-136[G-shopify-stock], T-142[G-shopify-stock]: Shopify stock levels stuck since Tuesday night: WMS quantities are right and orders come in, but the shop still shows old stock at several customers (evidence T-124[G-shopify-stock], T-127[G-shopify-stock], T-132[G-shopify-stock], T-136[G-shopify-stock], T-142[G-shopify-stock])
- pass 6 **applied** move T-129[G-dispatch-mail] -> C94: Follow-up on VP-6321: the dispatch email still doesn't arrive, same missing shipping notification outage (evidence T-129[G-dispatch-mail], T-116[G-dispatch-mail])
- pass 6 **applied** new_cluster T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment]: PrestaShop orders paid in the shop arrive in the WMS as awaiting payment and can't be picked, since this morning (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
