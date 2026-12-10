# dev-tiered-opus-on-baseline

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $1.1178 fresh, $1.1178 including cached (10 fresh calls, 0 cached; failed calls cost $0.0000).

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

## Reconcile passes (claude-opus-5-5)

10 passes, 129880 input and 10785 output tokens in total; CLI cost $1.1178 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 14 | 4627 | 948 | 0.0496 | 2 | 2 | 0 |
| 2 | 12-03T00:00 | 34 | 22 | 7111 | 1734 | 0.0771 | 5 | 5 | 0 |
| 3 | 12-04T00:00 | 50 | 23 | 9260 | 665 | 0.0729 | 3 | 3 | 0 |
| 4 | 12-05T00:00 | 65 | 29 | 11402 | 1355 | 0.1038 | 5 | 5 | 0 |
| 5 | 12-06T00:00 | 80 | 35 | 13459 | 1091 | 0.1150 | 3 | 3 | 0 |
| 6 | 12-07T00:00 | 94 | 41 | 15378 | 1216 | 0.1328 | 3 | 3 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 17293 | 664 | 0.1371 | 2 | 2 | 0 |
| 8 | 12-09T00:00 | 107 | 56 | 17426 | 720 | 0.1393 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 101 | 61 | 16929 | 1140 | 0.1437 | 1 | 1 | 0 |
| 10 | 12-10T15:58 | 101 | 69 | 16995 | 1252 | 0.1465 | 4 | 4 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2337 + 141.1 × tickets, output ≈ 1292 + -2.82 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 9250 | 1153 | 0.060 | 0.060 |
| 50 | 350 | 1.00 | 51712 | 303 | 0.213 | 0.213 |
| 200 | 1400 | 1.00 | 199835 | 0 | 0.799 | 0.799 |

## Every proposal

- pass 1 **applied** move T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-008[G-gls-de-labels], T-012[G-gls-de-labels], T-013[G-gls-de-labels], T-015[G-gls-de-labels] -> C1: Same GLS Germany label outage: labels to DE (Essen, Kiel, Leipzig, Bremen) fail since 12-01 morning at five sites, other destinations and printers fine (evidence T-001[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-008[G-gls-de-labels], T-012[G-gls-de-labels], T-013[G-gls-de-labels], T-015[G-gls-de-labels])
- pass 1 **applied** new_cluster T-002[G-shopify-orders], T-011[G-shopify-orders]: Loom Vetchlet Shopify order import stalled: paid orders after LV-7740 not reaching the warehouse pick list (evidence T-002[G-shopify-orders], T-011[G-shopify-orders])
- pass 2 **applied** merge C1 + C18: Same GLS Germany label outage: parcels to Hamburg/Berlin confirm but no label prints, while French parcels print fine (evidence T-021[G-gls-de-labels], T-034[G-gls-de-labels], T-001[G-gls-de-labels], T-005[G-gls-de-labels])
- pass 2 **applied** move T-016[G-gls-de-labels], T-023[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels] -> C1: GLS labels to Germany still failing (Ulm, Düsseldorf, timeouts), plus follow-ups on PS-2216 and VP-5984 already in the outage (evidence T-003[G-gls-de-labels], T-012[G-gls-de-labels], T-016[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels])
- pass 2 **applied** new_cluster T-017[G-gls-it-events], T-025[G-gls-it-events]: GLS Italy tracking not updating: parcels to Parma/Bologna delivered or at depot on GLS site but our page still shows pre-advice; not the German label outage (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** merge C6 + C15: Same Shopify order import outage: paid shop orders stop reaching the warehouse since ~07:20 on 1 Dec (evidence T-002[G-shopify-orders], T-006[G-shopify-orders], T-018[G-shopify-orders], T-011[G-shopify-orders]) WARN T-002 was moved by pass 1 (new_cluster); this changes it again; T-011 was moved by pass 1 (new_cluster); this changes it again
- pass 2 **applied** move T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders] -> C6: Shopify paid orders missing in the warehouse since Monday morning at other shops too; other channels import fine (evidence T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders], T-002[G-shopify-orders])
- pass 3 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events], T-036[G-gls-it-events] -> C31: GLS Italy tracking: the parcel shows as delivered or scanned in Italy on the GLS site, but our tracking link still shows 'data received'. This is not the GLS Germany label outage. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events], T-041[G-gls-it-events], T-047[G-gls-it-events], T-036[G-gls-it-events])
- pass 3 **applied** move T-039[G-gls-de-labels], T-042[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels] -> C1: Same GLS Germany label outage: no label comes out for German destinations after a long wait, at the same sites. T-042 also refers to FB-4829, which is already in this cluster. (evidence T-039[G-gls-de-labels], T-042[G-gls-de-labels], T-013[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels], T-012[G-gls-de-labels])
- pass 3 **applied** new_cluster T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp]: Colissimo to the US with duties paid by us: the customs section errors out and no label or customs papers are produced, at two sites. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-052[G-gls-de-labels], T-058[G-gls-de-labels] -> C1: Same GLS Germany label outage: German GLS parcels get no label, one with a 503 'Service Unavailable' page (evidence T-052[G-gls-de-labels], T-058[G-gls-de-labels], T-013[G-gls-de-labels], T-001[G-gls-de-labels])
- pass 4 **applied** move T-051[G-gls-it-events], T-056[G-gls-it-events] -> C31: Same GLS Italy tracking freeze: GLS shows the parcel moving or delivered, but our tracking link is stuck at 'announced'. T-051 is a follow-up on LV-7612 (evidence T-051[G-gls-it-events], T-025[G-gls-it-events], T-056[G-gls-it-events], T-036[G-gls-it-events])
- pass 4 **applied** move T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp] -> C44: Same Colissimo US duty-paid label failure: the customs step asks for a sender identifier and no label prints (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-062[G-dpd-parcel-count] -> C47: Same DPD failure on large multi-parcel shipments to one shop: no label pages come out, while small orders still ship (evidence T-062[G-dpd-parcel-count], T-053[G-dpd-parcel-count])
- pass 4 **applied** split T-065[one-off]: One-off: the customer typed the phone number wrong on the order; this is not the DPD label failure (evidence T-065[one-off]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 5 **applied** move T-073[G-gls-it-events] -> C31: Same GLS Italy tracking freeze: carrier site shows scans, our customer tracking stuck at first step (evidence T-073[G-gls-it-events], T-036[G-gls-it-events], T-056[G-gls-it-events])
- pass 5 **applied** move T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp] -> C44: Same Colissimo US duty-paid label rejection (sender identifier required) (evidence T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-055[G-colissimo-us-ddp])
- pass 5 **applied** move T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count] -> C47: Same DPD multi-parcel label failure: 11+ cartons to one store get no labels, single parcels still work (evidence T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 6 **applied** move T-092[G-gls-it-events] -> C31: Same GLS Italy tracking freeze: parcel delivered in Trieste but our order page stuck at 'announced' since Monday (evidence T-092[G-gls-it-events], T-056[G-gls-it-events], T-073[G-gls-it-events])
- pass 6 **applied** move T-083[G-colissimo-us-ddp] -> C44: Same Colissimo USA duties-prepaid customs rejection: works with recipient-paid duties, refused once switched back to prepaid (evidence T-083[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp])
- pass 6 **applied** move T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count] -> C47: Same DPD multi-carton label failure: 13 and 18 carton shipments fail ('parcel list invalid') while small or split shipments print (evidence T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 7 **applied** new_cluster T-105[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print]: Quai Brumel print stations stuck since 12-07: label PDFs exist but jobs stay queued on benches B, C and D, whatever the carrier. This is not the Colissimo US customs rejection. (evidence T-105[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print]) WARN carriers differ (Colissimo vs GLS)
- pass 7 **applied** move T-102[G-dpd-parcel-count] -> C47: Same DPD problem with large shipments to one address: the 11-carton consignment fails but the 10-carton one prints. (evidence T-102[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 8 **applied** move T-114[G-brumel-print] -> C93: Same Quai Brumel print server fault: label PDF exists but print jobs stay queued at the Brumel stations. This ticket shows 'spool: no space left'. (evidence T-114[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print], T-109[G-brumel-print])
- pass 8 **applied** new_cluster T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail]: Dispatch-notification email outage since 12-08 morning: shipping confirmation emails are not sent at Loom Vetchlet, Virepot or Bocalume, while purchase confirmations and carrier SMS still arrive. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 9 **applied** new_cluster T-124[G-shopify-stock], T-127[G-shopify-stock], T-132[G-shopify-stock]: Shopify stock stuck at old quantity since 12-08 evening: WMS has the new count (3, 0, 4) but the shop still shows the old one, at three orgs; orders do reach the warehouse, so this is not C6's earlier order-import problem (evidence T-124[G-shopify-stock], T-127[G-shopify-stock], T-132[G-shopify-stock])
- pass 10 **applied** move T-123[G-dispatch-mail], T-129[G-dispatch-mail] -> C107: Same shipping-email outage: orders ship but the 'your order has shipped' email never arrives; receipt and invoice emails still go out (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail], T-123[G-dispatch-mail], T-129[G-dispatch-mail])
- pass 10 **applied** move T-136[G-shopify-stock] -> C120: Follow-up on PS-MOU-8: WMS stock at zero, Shopify still shows 7, same Shopify stock sync failure (evidence T-124[G-shopify-stock], T-136[G-shopify-stock])
- pass 10 **applied** move T-142[G-shopify-stock] -> C120: Follow-up on BC-COQ: Shopify hasn't picked up stock changes since Tuesday night, same sync failure (evidence T-132[G-shopify-stock], T-142[G-shopify-stock])
- pass 10 **applied** new_cluster T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment]: PrestaShop orders paid in the shop arrive in the WMS stuck as 'awaiting payment' and can't be picked; two companies this morning (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
