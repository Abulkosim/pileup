# dev-tiered-sonnet-on-baseline

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.5438 fresh, $0.5438 including cached (10 fresh calls, 0 cached; failed calls cost $0.0000).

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

10 passes, 129812 input and 9296 output tokens in total; CLI cost $0.5438 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 14 | 4630 | 743 | 0.0228 | 2 | 2 | 0 |
| 2 | 12-03T00:00 | 34 | 21 | 7099 | 1025 | 0.0314 | 3 | 3 | 0 |
| 3 | 12-04T00:00 | 50 | 23 | 9265 | 1070 | 0.0405 | 4 | 3 | 1 |
| 4 | 12-05T00:00 | 65 | 30 | 11391 | 1189 | 0.0502 | 6 | 5 | 1 |
| 5 | 12-06T00:00 | 80 | 38 | 13481 | 1088 | 0.0576 | 4 | 4 | 0 |
| 6 | 12-07T00:00 | 94 | 41 | 15364 | 766 | 0.0619 | 3 | 3 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 17279 | 914 | 0.0710 | 2 | 2 | 0 |
| 8 | 12-09T00:00 | 107 | 56 | 17412 | 842 | 0.0708 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 101 | 61 | 16910 | 882 | 0.0692 | 2 | 2 | 0 |
| 10 | 12-10T15:58 | 101 | 67 | 16981 | 777 | 0.0684 | 2 | 2 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2343 + 140.9 × tickets, output ≈ 1004 + -0.98 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 9247 | 956 | 0.028 | 0.028 |
| 50 | 350 | 1.00 | 51660 | 661 | 0.110 | 0.110 |
| 200 | 1400 | 1.00 | 199614 | 0 | 0.399 | 0.399 |

## Every proposal

- pass 1 **applied** merge C1 + C3 + C5 + C8 + C11 + C12 + C14: Same GLS Germany label failure on 1 Dec: parcels to German addresses can't be closed or get no label or tracking number at several sites, while other shipments print fine. (evidence T-001[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-008[G-gls-de-labels], T-012[G-gls-de-labels], T-013[G-gls-de-labels], T-015[G-gls-de-labels])
- pass 1 **applied** merge C2 + C10 + C6: Paid web shop orders are not arriving in the warehouse since the morning of 1 Dec, at Loom Vetchlet (Shopify) and Virepot. (evidence T-002[G-shopify-orders], T-011[G-shopify-orders], T-006[G-shopify-orders])
- pass 2 **applied** new_cluster T-017[G-gls-it-events], T-025[G-gls-it-events]: GLS Italy tracking not updating: parcels delivered or at Bologna depot still show as pre-advised on our order pages. This is not the German label failure. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** merge C1 + C17 + C15 + C19 + C22 + C24 + C26 + C28: Same GLS Germany label failure since 1 Dec: parcels to German addresses get no label or tracking number at several sites, including follow-ups on PS-2216 and VP-5984. (evidence T-001[G-gls-de-labels], T-005[G-gls-de-labels], T-013[G-gls-de-labels], T-021[G-gls-de-labels], T-034[G-gls-de-labels], T-016[G-gls-de-labels], T-003[G-gls-de-labels], T-023[G-gls-de-labels])
- pass 2 **applied** merge C2 + C18 + C23 + C27: Same Shopify import failure: paid web orders have not reached the warehouse since the morning of 1 Dec, at several sites. (evidence T-002[G-shopify-orders], T-006[G-shopify-orders], T-018[G-shopify-orders], T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders])
- pass 3 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events] -> C30: These are Italian parcels (Turin, Pisa) that moved or arrived with GLS while our tracking page stayed at the first step. They are not the German label failure. (evidence T-041[G-gls-it-events], T-047[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 3 **rejected** merge C30 + C31: Same GLS Italy tracking fault: GLS shows scans or delivery, but our tracking link is still at pre-advice. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events], T-036[G-gls-it-events]) — conflict: a ticket in these clusters was already changed in this pass
- pass 3 **applied** merge C1 + C34 + C36 + C40 + C42: Same GLS Germany label outage: parcels to DE get no label and sit blocked at several sites. FB-4923 is reported as the same problem as FB-4829. (evidence T-001[G-gls-de-labels], T-013[G-gls-de-labels], T-039[G-gls-de-labels], T-042[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels])
- pass 3 **applied** merge C33 + C38: Same Colissimo problem on US parcels with duties prepaid: the customs step errors and no label comes out, at two sites the same day. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** merge C1 + C44 + C50: Same GLS Germany label failure: parcels to DE get no label, one with a 'Service Unavailable' error, still happening on 4 Dec. (evidence T-013[G-gls-de-labels], T-052[G-gls-de-labels], T-058[G-gls-de-labels], T-039[G-gls-de-labels])
- pass 4 **applied** move T-064[G-gls-it-events] -> C30: GLS Milan parcel was collected but our tracking still shows it as announced: this is the Italy tracking problem, not the German label failure. (evidence T-064[G-gls-it-events], T-041[G-gls-it-events], T-017[G-gls-it-events])
- pass 4 **rejected** merge C30 + C31 + C43 + C48: Same GLS Italy tracking freeze: GLS shows parcels moving or delivered, but our tracking page stays at 'announced'. (evidence T-025[G-gls-it-events], T-036[G-gls-it-events], T-051[G-gls-it-events], T-056[G-gls-it-events]) — conflict: a ticket in these clusters was already changed in this pass
- pass 4 **applied** merge C33 + C47 + C52: Same Colissimo US duty-paid label rejection at the customs step, apparently asking for a sender identifier. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp], T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 4 **applied** split T-065[one-off]: A one-off typo in a recipient's phone number, unrelated to the DPD label failure. (evidence T-065[one-off], T-053[G-dpd-parcel-count]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 4 **applied** move T-062[G-dpd-parcel-count] -> C45: Same DPD fault on large multi-parcel shipments: no labels for 12 or 14 cartons, while small orders go through. (evidence T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 5 **applied** merge C30 + C48 + C31 + C43 + C61: Same GLS Italy tracking fault: GLS shows parcels moving or delivered in Italy, but our tracking page stays at 'announced'. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events], T-056[G-gls-it-events], T-036[G-gls-it-events], T-051[G-gls-it-events], T-073[G-gls-it-events])
- pass 5 **applied** move T-078[G-gls-it-events] -> C30: Genoa parcel is out for delivery on the GLS site while our link still shows creation: this is the Italy tracking fault, not the German label outage. (evidence T-078[G-gls-it-events], T-017[G-gls-it-events], T-047[G-gls-it-events])
- pass 5 **applied** move T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp] -> C33: Same Colissimo US duty-paid failure: labels are rejected at customs or sender details. (evidence T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 5 **applied** move T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count] -> C45: Same DPD fault: no labels for large multi-carton shipments to one shop, while small shipments go through. (evidence T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 6 **applied** move T-092[G-gls-it-events] -> C30: Same GLS Italy tracking fault: parcel arrived in Trieste but our order page is still stuck at 'announced'. (evidence T-092[G-gls-it-events], T-056[G-gls-it-events], T-068[G-gls-it-events])
- pass 6 **applied** move T-083[G-colissimo-us-ddp] -> C33: Same Colissimo US duties-paid failure: customs file is refused on DDP terms, while duties-unpaid gets a preview. (evidence T-083[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp])
- pass 6 **applied** move T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count] -> C45: Same DPD fault on large multi-carton shipments: 13 and 18 parcels get no labels, while smaller shipments print. (evidence T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 7 **applied** new_cluster T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print]: Print jobs stuck at Quai Brumel on 7 Dec: PDFs and labels open fine but nothing prints from stations B, C and D. This is a site printing fault, not the Colissimo US customs refusal. (evidence T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print]) WARN carriers differ (GLS vs DPD)
- pass 7 **applied** move T-102[G-dpd-parcel-count] -> C45: Same DPD multi-carton label failure: the 11-carton consignment fails while the 10-carton one to the same branch prints. (evidence T-102[G-dpd-parcel-count], T-069[G-dpd-parcel-count], T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 8 **applied** move T-114[G-brumel-print] -> C91: Same print failure at Quai Brumel: documents exist but won't print at the packing stations, and this one reports the print queue has no disk space left. (evidence T-114[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print])
- pass 8 **applied** merge C93 + C98 + C101: Same notification fault on 8 Dec: orders ship but buyers get no despatch email, at three customers, while purchase confirmations or carrier texts still arrive. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 9 **applied** new_cluster T-127[G-shopify-stock], T-124[G-shopify-stock], T-132[G-shopify-stock]: Shopify still shows old stock quantities after WMS stock went down, at three brands. This is stock not being sent to the shop, not the earlier problem of web orders not reaching the warehouse. (evidence T-127[G-shopify-stock], T-124[G-shopify-stock], T-132[G-shopify-stock], T-002[G-shopify-orders], T-018[G-shopify-orders], T-031[G-shopify-orders])
- pass 9 **applied** move T-123[G-dispatch-mail], T-129[G-dispatch-mail] -> C93: Same missing dispatch email: parcels leave but the shipping notice never arrives, while other emails do. T-129 follows up on VP-6321, already in this incident. (evidence T-123[G-dispatch-mail], T-129[G-dispatch-mail], T-116[G-dispatch-mail], T-111[G-dispatch-mail])
- pass 10 **applied** merge C117 + C118 + C124: Same Shopify stock sync failure: the shop has shown old quantities since Tuesday night while WMS stock is correct (PS-MOU-8, BC-COQ follow-ups included). (evidence T-124[G-shopify-stock], T-127[G-shopify-stock], T-132[G-shopify-stock], T-136[G-shopify-stock], T-142[G-shopify-stock])
- pass 10 **applied** merge C119 + C122 + C127: Same PrestaShop payment status problem today: orders paid in the shop arrive in the WMS as awaiting payment and can't be picked. (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
