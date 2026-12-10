# dev-tiered-sonnet-on-baseline

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.5375 fresh, $0.5375 including cached (10 fresh calls, 0 cached; failed calls cost $0.0000).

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
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `other · shopify · followup` — why: shared: system=shopify, follow-up from same requester or org, same order ref as T-006; score 7.74
- **T-022** [G-shopify-orders] 12-02T08:48 Pli Sélive: Shop orders missing from morning wave `other · shopify`
- **T-027** [G-shopify-orders] 12-02T10:41 Nubrelia: No entra NB-3174 de la tienda `other · shopify`
- **T-031** [G-shopify-orders] 12-02T13:29 Loom Vetchlet: LV-7776 missed as well `other · shopify`
- **T-124** [G-shopify-stock] 12-09T07:18 Pli Sélive: Shopify vend encore la tasse mousse `other · shopify`
- **T-127** [G-shopify-stock] 12-09T09:03 Nubrelia: Stock viejo en la tienda NB-LINO `stock_mismatch · shopify · followup` — why: shared: symptom=stock_mismatch, system=shopify, follow-up from same requester or org; score 5
- **T-132** [G-shopify-stock] 12-09T13:08 Bocalume: BC-COQ / 24 sur la boutique, 4 dispo ici `other · shopify`
- **T-136** [G-shopify-stock] 12-10T06:32 Pli Sélive: Re PS-MOU-8 maintenant deux ventes en trop `other · shopify · followup` — note: ambiguous follow-up: the org has 12 open threads (C2, C113, C103, C93, C89, C43, C46, C80, C30, C60, C1, C41) and nothing but the org ties this ticket to C113, C103, C93, C89, C43, C46, C80, C30, C60, C1, C41
- **T-142** [G-shopify-stock] 12-10T09:38 Bocalume: Online quantities still yesterday's problem `other · shopify · followup` — note: ambiguous follow-up: the org has 11 open threads (C2, C106, C110, C92, C43, C46, C79, C30, C61, C1, C47) and nothing but the org ties this ticket to C106, C110, C92, C43, C46, C79, C30, C61, C1, C47

## Missed joins (0)

## Reconcile passes (claude-sonnet-5-5)

10 passes, 128879 input and 8888 output tokens in total; CLI cost $0.5375 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 14 | 4585 | 869 | 0.0239 | 2 | 2 | 0 |
| 2 | 12-03T00:00 | 34 | 21 | 7054 | 876 | 0.0299 | 3 | 3 | 0 |
| 3 | 12-04T00:00 | 50 | 23 | 9220 | 1033 | 0.0401 | 4 | 3 | 1 |
| 4 | 12-05T00:00 | 65 | 30 | 11349 | 1092 | 0.0492 | 5 | 5 | 0 |
| 5 | 12-06T00:00 | 80 | 35 | 13413 | 798 | 0.0546 | 3 | 3 | 0 |
| 6 | 12-07T00:00 | 94 | 41 | 15332 | 761 | 0.0619 | 3 | 3 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 17247 | 881 | 0.0707 | 2 | 2 | 0 |
| 8 | 12-09T00:00 | 107 | 56 | 17238 | 851 | 0.0704 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 101 | 61 | 16680 | 808 | 0.0677 | 2 | 2 | 0 |
| 10 | 12-10T15:58 | 101 | 67 | 16761 | 919 | 0.0692 | 2 | 2 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2347 + 139.6 × tickets, output ≈ 962 + -0.97 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 9188 | 915 | 0.028 | 0.028 |
| 50 | 350 | 1.00 | 51213 | 622 | 0.109 | 0.109 |
| 200 | 1400 | 1.00 | 197812 | 0 | 0.396 | 0.396 |

## Every proposal

- pass 1 **applied** merge C1 + C3 + C5 + C8 + C11 + C12 + C14: Likely one GLS Germany label outage on 1 Dec: parcels for German addresses can't get a label or be closed at several sites, while other shipments and printers work (evidence T-001[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-008[G-gls-de-labels], T-012[G-gls-de-labels], T-013[G-gls-de-labels], T-015[G-gls-de-labels])
- pass 1 **applied** merge C2 + C10 + C6: Paid web shop orders not reaching the warehouse since the morning of 1 Dec: Loom Vetchlet stops at LV-7740, Virepot is missing VP-6011 and 6012 (Virepot's shop platform isn't named) (evidence T-002[G-shopify-orders], T-011[G-shopify-orders], T-006[G-shopify-orders])
- pass 2 **applied** new_cluster T-017[G-gls-it-events], T-025[G-gls-it-events]: GLS Italy tracking not updating: GLS shows parcels at depot or delivered, our order page still shows pre-advice. Not the German label failure. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** merge C1 + C17 + C15 + C19 + C22 + C24 + C26 + C28: Same GLS Germany label failure since 1 Dec: parcels to German addresses hang or time out with no label, at several sites, including follow-ups on blocked orders. (evidence T-001[G-gls-de-labels], T-013[G-gls-de-labels], T-016[G-gls-de-labels], T-021[G-gls-de-labels], T-023[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels])
- pass 2 **applied** merge C2 + C18 + C23 + C27: Same Shopify import failure since the morning of 1 Dec: paid shop orders never reach the warehouse pick list, at several customers. (evidence T-002[G-shopify-orders], T-006[G-shopify-orders], T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders])
- pass 3 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events] -> C30: These are GLS Italy parcels (Turin, Pisa) already delivered but with our tracking page stuck, not the Germany label failure. (evidence T-041[G-gls-it-events], T-047[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 3 **rejected** merge C30 + C31: Same GLS Italy tracking fault: GLS shows scans or delivery while our tracking link stays at the first step. (evidence T-036[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events]) — conflict: a ticket in these clusters was already changed in this pass
- pass 3 **applied** merge C1 + C34 + C36 + C40 + C42: Same GLS Germany label outage: parcels to DE get no label since Monday. FB-4923 is reported as the same problem as FB-4829. (evidence T-039[G-gls-de-labels], T-042[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels], T-013[G-gls-de-labels], T-001[G-gls-de-labels])
- pass 3 **applied** new_cluster T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp]: Colissimo shipments to the US with duties prepaid fail at the customs step at two sites, so no label or document comes out. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-052[G-gls-de-labels], T-058[G-gls-de-labels] -> C1: Same GLS Germany label failure: German parcels get no label, one showing 'Service Unavailable' as seen earlier in the week (evidence T-052[G-gls-de-labels], T-058[G-gls-de-labels], T-013[G-gls-de-labels], T-023[G-gls-de-labels])
- pass 4 **applied** move T-064[G-gls-it-events], T-036[G-gls-it-events], T-051[G-gls-it-events], T-056[G-gls-it-events] -> C30: Same GLS Italy tracking fault: GLS shows parcels moving or collected, but our tracking page stays at 'announced' (T-064 is Milan tracking, not a German label failure) (evidence T-064[G-gls-it-events], T-036[G-gls-it-events], T-051[G-gls-it-events], T-056[G-gls-it-events], T-025[G-gls-it-events])
- pass 4 **applied** move T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp] -> C43: Same Colissimo US problem: duty-paid labels rejected at customs, with a request for sender details or a sender identifier (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-062[G-dpd-parcel-count] -> C46: Same DPD failure on large multi-parcel shipments: no labels come out, while small orders still go through (evidence T-062[G-dpd-parcel-count], T-053[G-dpd-parcel-count])
- pass 4 **applied** split T-065[one-off]: One-off: the customer mistyped a phone number and wants it passed to the DPD driver; not the multi-parcel label failure (evidence T-065[one-off], T-053[G-dpd-parcel-count]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 5 **applied** move T-073[G-gls-it-events] -> C30: Same GLS Italy tracking freeze: the carrier site shows scans up to out for delivery, but the customer view in the WMS is stuck at the first step. (evidence T-073[G-gls-it-events], T-025[G-gls-it-events], T-056[G-gls-it-events], T-078[G-gls-it-events])
- pass 5 **applied** move T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp] -> C43: Same Colissimo US duties-paid failure: parcels to the US with taxes paid by the shop are rejected, one of them on the sender details, so no label comes out. (evidence T-066[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 5 **applied** move T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count] -> C46: Same DPD multi-parcel label failure: shipments of 11 to 16 cartons to one address get no labels, while small shipments go through. (evidence T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 6 **applied** move T-092[G-gls-it-events] -> C30: Same GLS Italy tracking freeze: parcel arrived in Trieste but our order page never moved past 'announced' (evidence T-092[G-gls-it-events], T-056[G-gls-it-events], T-073[G-gls-it-events])
- pass 6 **applied** move T-083[G-colissimo-us-ddp] -> C43: Same Colissimo US duty-paid failure: customs file refused only when the sale is set to duties paid by sender (evidence T-083[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp])
- pass 6 **applied** move T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count] -> C46: Same DPD large multi-parcel label failure: 13 and 18 carton shipments will not generate labels, while smaller splits print (evidence T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count], T-062[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 7 **applied** new_cluster T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print]: Print jobs stuck at Quai Brumel since Monday morning: PDFs open but pack stations B, C and D print nothing, across GLS, DPD and Colissimo. T-105 is not the Colissimo US customs problem. (evidence T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print]) WARN carriers differ (GLS vs DPD)
- pass 7 **applied** move T-102[G-dpd-parcel-count] -> C46: Same DPD multi-carton label failure: the 10-carton shipment printed but the 11-carton one to the same branch failed. (evidence T-102[G-dpd-parcel-count], T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count])
- pass 8 **applied** move T-114[G-brumel-print] -> C92: Same print fault at the Brumel site: documents open but won't come out at the benches, and this one reports the print queue has no space left. (evidence T-114[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print])
- pass 8 **applied** new_cluster T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail]: Dispatch emails not reaching buyers on 8 December at three customers, although orders shipped and purchase receipts still arrive. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 9 **applied** move T-124[G-shopify-stock], T-132[G-shopify-stock] -> C2: Same Shopify stock sync failure: the shop still shows old quantities after the warehouse stock dropped, at several sites. (evidence T-127[G-shopify-stock], T-124[G-shopify-stock], T-132[G-shopify-stock])
- pass 9 **applied** move T-123[G-dispatch-mail], T-129[G-dispatch-mail] -> C106: Same missing dispatch email problem: parcels leave but the 'order shipped' notice never arrives; T-129 is a follow-up on VP-6321. (evidence T-123[G-dispatch-mail], T-129[G-dispatch-mail], T-116[G-dispatch-mail], T-111[G-dispatch-mail])
- pass 10 **applied** move T-136[G-shopify-stock], T-142[G-shopify-stock] -> C2: Same Shopify stock sync failure: the WMS quantity is right but the shop still shows old stock; T-136 follows up on PS-MOU-8 and T-142 on BC-COQ. (evidence T-124[G-shopify-stock], T-136[G-shopify-stock], T-132[G-shopify-stock], T-142[G-shopify-stock])
- pass 10 **applied** new_cluster T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment]: PrestaShop payment status not reaching the WMS: orders paid in the shop arrive as awaiting payment and can't be picked, at two customers today. (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
