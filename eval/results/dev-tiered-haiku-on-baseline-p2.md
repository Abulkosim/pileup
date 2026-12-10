# dev-tiered-haiku-on-baseline

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0415 fresh, $0.0415 including cached (10 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 96.1 / 100.0 / **98.0** |
| pairwise P / R | 93.7 / 100.0 |
| groups recovered | 7 / 9 |
| false merges (clusters) | 1 (cross-group 1, severe 1) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 0 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 1 | **NO** |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 1 | **NO** |
| B-cubed F1 (normal) | >= 95% | 98.0 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 100.0 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 100.0 | 100.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | no |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 25): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- **not recovered** G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (1)

### Cluster of 12: G-shopify-orders×7, G-shopify-stock×5
- **T-002** [G-shopify-orders] 12-01T07:51 Loom Vetchlet: Where's web 7743? `other · shopify`
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `stock_mismatch · followup`
- **T-011** [G-shopify-orders] 12-01T12:36 Loom Vetchlet: Fwd: another sale after 7743 `other · shopify · followup` — note: ambiguous follow-up: the org has 2 open threads (C2, C8) and nothing but the org ties this ticket to C8
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `other · shopify · followup` — why: shared: follow-up from same requester or org, same order ref as T-006; score 6.69
- **T-022** [G-shopify-orders] 12-02T08:48 Pli Sélive: Shop orders missing from morning wave `other · shopify`
- **T-027** [G-shopify-orders] 12-02T10:41 Nubrelia: No entra NB-3174 de la tienda `other · shopify`
- **T-031** [G-shopify-orders] 12-02T13:29 Loom Vetchlet: LV-7776 missed as well `other · shopify`
- **T-124** [G-shopify-stock] 12-09T07:18 Pli Sélive: Shopify vend encore la tasse mousse `other · shopify`
- **T-127** [G-shopify-stock] 12-09T09:03 Nubrelia: Stock viejo en la tienda NB-LINO `stock_mismatch · shopify · followup` — why: shared: symptom=stock_mismatch, system=shopify, follow-up from same requester or org; score 5
- **T-132** [G-shopify-stock] 12-09T13:08 Bocalume: BC-COQ / 24 sur la boutique, 4 dispo ici `other · shopify`
- **T-136** [G-shopify-stock] 12-10T06:32 Pli Sélive: Re PS-MOU-8 maintenant deux ventes en trop `other · shopify · followup` — note: ambiguous follow-up: the org has 12 open threads (C6, C114, C104, C94, C90, C44, C47, C81, C31, C61, C1, C42) and nothing but the org ties this ticket to C114, C104, C94, C90, C44, C47, C81, C31, C61, C1, C42
- **T-142** [G-shopify-stock] 12-10T09:38 Bocalume: Online quantities still yesterday's problem `other · shopify · followup` — note: ambiguous follow-up: the org has 11 open threads (C6, C107, C111, C93, C44, C47, C80, C31, C62, C1, C48) and nothing but the org ties this ticket to C107, C111, C93, C44, C47, C80, C31, C62, C1, C48

## Missed joins (0)

## Reconcile passes (claude-haiku-5-5)

10 passes, 129151 input and 37884 output tokens in total; CLI cost $0.0415 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 14 | 4607 | 3375 | 0.0025 | 4 | 4 | 0 |
| 2 | 12-03T00:00 | 34 | 22 | 7091 | 4781 | 0.0035 | 4 | 4 | 0 |
| 3 | 12-04T00:00 | 50 | 23 | 9240 | 3589 | 0.0033 | 7 | 7 | 0 |
| 4 | 12-05T00:00 | 65 | 29 | 11382 | 3556 | 0.0037 | 5 | 5 | 0 |
| 5 | 12-06T00:00 | 80 | 35 | 13439 | 3520 | 0.0041 | 3 | 3 | 0 |
| 6 | 12-07T00:00 | 94 | 41 | 15358 | 3215 | 0.0043 | 4 | 4 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 17273 | 4066 | 0.0051 | 2 | 2 | 0 |
| 8 | 12-09T00:00 | 107 | 56 | 17264 | 4549 | 0.0054 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 101 | 61 | 16708 | 4275 | 0.0051 | 4 | 4 | 0 |
| 10 | 12-10T15:58 | 101 | 67 | 16789 | 2958 | 0.0045 | 3 | 3 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2374 + 139.6 × tickets, output ≈ 3760 + 0.38 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 9215 | 3778 | 0.014 | 0.014 |
| 50 | 350 | 1.00 | 51239 | 3893 | 0.035 | 0.035 |
| 200 | 1400 | 1.00 | 197834 | 4291 | 0.110 | 0.110 |

## Every proposal

- pass 1 **applied** move T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-012[G-gls-de-labels], T-015[G-gls-de-labels] -> C1: Same GLS Germany label outage as C1: labels to DE (Essen, Bremen, Leipzig, Allemagne) fail at the print step at several sites, while other destinations print fine. (evidence T-001[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-012[G-gls-de-labels], T-015[G-gls-de-labels])
- pass 1 **applied** move T-008[G-gls-de-labels] -> C1: Likely the same GLS Germany fault: LV-7681 to Kiel has no tracking number and reprint returns nothing, which fits labels not being generated for GLS DE. (evidence T-008[G-gls-de-labels], T-001[G-gls-de-labels])
- pass 1 **applied** move T-013[G-gls-de-labels] -> C1: Probable same GLS DE service fault: at the Fenoufle site, closing a GLS DE shipment returns 'Service temporarily unavailable', the same site and carrier as the Essen label failure in C1. (evidence T-013[G-gls-de-labels], T-001[G-gls-de-labels])
- pass 1 **applied** new_cluster T-002[G-shopify-orders], T-011[G-shopify-orders]: Shopify orders stopped reaching the Loom Vetchlet warehouse screen after LV-7740: the pick list still ends at 7740 while later web orders (7743, 7759) are paid. (evidence T-002[G-shopify-orders], T-011[G-shopify-orders])
- pass 2 **applied** merge C1 + C18: Same GLS Germany label outage: labels to DE (Hamburg, Berlin) stall or cannot be pasted at Nef Sorne, like the Essen, Leipzig and Bremen cases in C1. (evidence T-021[G-gls-de-labels], T-034[G-gls-de-labels], T-001[G-gls-de-labels], T-012[G-gls-de-labels])
- pass 2 **applied** move T-016[G-gls-de-labels], T-023[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels] -> C1: Same GLS Germany label outage: PS-2216 and VP-5984 are follow-ups of C1 orders; FB-4840, LV-7792, FB-4851 and PS-2314 (Ulm) are German GLS labels that time out or never print. (evidence T-003[G-gls-de-labels], T-012[G-gls-de-labels], T-023[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels])
- pass 2 **applied** new_cluster T-017[G-gls-it-events], T-025[G-gls-it-events]: GLS Italy tracking status out of sync: GLS shows delivered or at depot (Parma, Bologna) while our shop page still shows announced or pre-advice. Not a German label problem. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** merge C6 + C15 + C19 + C24 + C28: Same Shopify order-import break: paid web orders since Dec 1 07:18 never reach the warehouse pick list at Loom Vetchlet, Pli Sélive, Nubrelia and Virepot, and the import button adds zero lines. (evidence T-002[G-shopify-orders], T-011[G-shopify-orders], T-006[G-shopify-orders], T-018[G-shopify-orders], T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders]) WARN T-002 was moved by pass 1 (new_cluster); this changes it again; T-011 was moved by pass 1 (new_cluster); this changes it again
- pass 3 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events] -> C31: These are GLS Italy tracking problems (Turin and Pisa: portal status wrong or delivered while our link shows not shipped), not the German GLS label outage in C1. (evidence T-041[G-gls-it-events], T-047[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 3 **applied** move T-036[G-gls-it-events] -> C31: Same GLS Italy tracking-link fault: GLS scanned the parcel in Italy but our tracking link stays at step one. (evidence T-036[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 3 **applied** move T-048[G-gls-de-labels] -> C1: Same GLS Germany label outage: German orders at Bielefeld-area site block with a blank result after a long wait. (evidence T-048[G-gls-de-labels], T-013[G-gls-de-labels], T-001[G-gls-de-labels])
- pass 3 **applied** move T-039[G-gls-de-labels] -> C1: Same GLS Germany label outage: LV-7821 to GLS Germany will not produce a label, same as the other German GLS blocks. (evidence T-039[G-gls-de-labels], T-001[G-gls-de-labels], T-013[G-gls-de-labels])
- pass 3 **applied** move T-050[G-gls-de-labels] -> C1: Same GLS Germany print/label failure: Cologne parcel, no paper, same as Monday's German GLS block. (evidence T-050[G-gls-de-labels], T-012[G-gls-de-labels])
- pass 3 **applied** move T-042[G-gls-de-labels] -> C1: Same GLS Germany block as FB-4829 at Quai Brumel; the DE cart now sits in overflow. (evidence T-042[G-gls-de-labels], T-013[G-gls-de-labels])
- pass 3 **applied** new_cluster T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp]: Colissimo US duty-paid label fails at the customs panel (red on customs part, panel drops out); separate from the GLS issues. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-052[G-gls-de-labels], T-058[G-gls-de-labels] -> C1: Same GLS Germany label outage as C1: labels for DE destinations fail or time out, and T-058 got a 503 on the same GLS DE step. (evidence T-052[G-gls-de-labels], T-058[G-gls-de-labels], T-039[G-gls-de-labels], T-028[G-gls-de-labels])
- pass 4 **applied** move T-051[G-gls-it-events], T-056[G-gls-it-events] -> C31: Same GLS Italy tracking gap as C31: GLS shows the parcel moving while the shop tracking link stays at 'announced'. (evidence T-051[G-gls-it-events], T-056[G-gls-it-events], T-025[G-gls-it-events], T-036[G-gls-it-events])
- pass 4 **applied** move T-062[G-dpd-parcel-count] -> C47: Same DPD label failure as C47: DPD labels do not print (first page never comes out), same as LV-7901. (evidence T-062[G-dpd-parcel-count], T-053[G-dpd-parcel-count])
- pass 4 **applied** move T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp] -> C44: Same Colissimo US duty-paid label failure as C44: customs panel asks for sender data or drops out, label does not print. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** split T-065[one-off]: Not a DPD label fault: a typo in a phone number on one order, handled on its own. (evidence T-065[one-off]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 5 **applied** move T-073[G-gls-it-events] -> C31: Same GLS Italy tracking gap: the buyer-facing link stays at 'announced' while GLS shows scans in Italy. Customer Italian GLS scans missing on PS-2147 matches C31. (evidence T-073[G-gls-it-events], T-036[G-gls-it-events], T-056[G-gls-it-events], T-068[G-gls-it-events])
- pass 5 **applied** move T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp] -> C44: Same Colissimo US label block on duty-paid shipments, with the customs/sender panel rejecting the label. Joins the C44 Colissimo US group. (evidence T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp], T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 5 **applied** move T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count] -> C47: Same DPD multi-parcel label failure: a bulk order of 11 to 16 parcels to one address or stockist gets no labels, while single parcels print. Joins the C47 DPD group. (evidence T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 6 **applied** move T-092[G-gls-it-events] -> C31: Same GLS Italy tracking fault: parcel delivered in Trieste but the shop page still shows 'announced' since Monday. (evidence T-092[G-gls-it-events], T-056[G-gls-it-events], T-068[G-gls-it-events], T-086[G-gls-it-events])
- pass 6 **applied** move T-083[G-colissimo-us-ddp] -> C44: Same Colissimo USA duty-paid customs refusal: the sales-condition change makes the customs file fail, as on the other US Colissimo orders. (evidence T-083[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-066[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp])
- pass 6 **applied** move T-084[G-dpd-parcel-count] -> C47: Same DPD multi-carton label fault: 13 parcels to one consignee fail with 'parcel list invalid' while single parcels print. (evidence T-084[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 6 **applied** move T-088[G-dpd-parcel-count] -> C47: Same DPD bulk-replen label fault: 18 cartons to one store will not generate labels, as with the other multi-carton DPD orders. (evidence T-088[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 7 **applied** new_cluster T-105[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print]: Quai Brumel print queue stuck on 12-07 (jobs sit at 'waiting' from 07:40, packing printer B and the overflow poste C print nothing). Not a Colissimo or DPD label rule; the labels exist but the print station does not deliver them. (evidence T-105[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print]) WARN carriers differ (Colissimo vs GLS)
- pass 7 **applied** move T-102[G-dpd-parcel-count] -> C47: Same DPD multi-carton failure as the other DPD replen cases: an 11-carton consignment to one branch fails while smaller ones print. Joins the DPD parcel-limit cluster. (evidence T-102[G-dpd-parcel-count], T-069[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 8 **applied** move T-114[G-brumel-print] -> C93: Same Quai Brumel print spool failure: the spool is full and jobs queue at benches A, B, C and D while nothing prints. T-114 is the same site and symptom as the other four. (evidence T-114[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print], T-109[G-brumel-print])
- pass 8 **applied** new_cluster T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail]: Shipping notification emails not sent at three sites (Loom, Virepot, Bocalume): buyers get no despatch or on-its-way email while the purchase confirmation and the carrier SMS arrive. Looks like a notification outage, not a carrier fault. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 9 **applied** move T-124[G-shopify-stock] -> C6: Same Shopify stock sync problem: Shopify shows stock the WMS no longer has (WMS zero, shop shows 7). Matches C6. (evidence T-124[G-shopify-stock], T-127[G-shopify-stock])
- pass 9 **applied** move T-132[G-shopify-stock] -> C6: Same Shopify stock sync problem: exit movement is logged in the WMS but Shopify still shows the old quantity. Matches C6. (evidence T-132[G-shopify-stock], T-127[G-shopify-stock])
- pass 9 **applied** move T-129[G-dispatch-mail] -> C107: Same missing despatch email as VP-6321 (shipped, customer got the parcel, test mailbox gets no 'on its way' email). Matches C107. (evidence T-129[G-dispatch-mail], T-116[G-dispatch-mail])
- pass 9 **applied** move T-123[G-dispatch-mail] -> C107: Same shipped-order email outage: parcel left yesterday but the 'order has shipped' email never arrived. Matches C107. (evidence T-123[G-dispatch-mail], T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 10 **applied** move T-136[G-shopify-stock] -> C6: Same Shopify stock sync failure on PS-MOU-8: WMS shows zero, Shopify still shows seven, and orders keep coming in. (evidence T-124[G-shopify-stock], T-136[G-shopify-stock])
- pass 10 **applied** move T-142[G-shopify-stock] -> C6: Same Shopify stock sync failure at Bocalume: WMS quantities are right but the shop has not picked up any adjustment since Tuesday night, as with BC-COQ in C6. (evidence T-132[G-shopify-stock], T-142[G-shopify-stock])
- pass 10 **applied** new_cluster T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment]: PrestaShop orders paid in the shop but held as unpaid in the WMS (payment status not synced), so they cannot be put into a wave. Three customers on 12-10. (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
