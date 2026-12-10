# dev-tiered-haiku

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0446 fresh, $0.1540 including cached (10 fresh calls, 185 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 95.2 / **97.5** |
| pairwise P / R | 100.0 / 82.8 |
| groups recovered | 9 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 4 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 97.5 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 90.9 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 71.2 | 84.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 21+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (4)

### G-gls-de-labels: main cluster holds 21 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-008; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 6.98 [follow-up from same requester or org, same order ref as T-008]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.99 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score -0.01 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-023** [G-gls-de-labels] 12-02T09:06 Fenoufle: FB-4840 encore une `other · GLS · DE · followup` — why: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 6.99 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C3 (T-004[one-off]): score 5.66 [carrier=GLS, follow-up from same requester or org] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C8 (T-020[one-off]): score 3.99 [follow-up from same requester or org] VETO cluster is one person's problem (all members individual)
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-012; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 6.98 [follow-up from same requester or org, same order ref as T-012]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer out of paper at Cour Luse, a site-specific cause. The cluster is a TMS label-generation failure, and the earlier Virepot printer test worked.
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

## Reconcile passes (claude-haiku-5-5)

10 passes, 155770 input and 33426 output tokens in total; CLI cost $0.0446 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 5242 | 1341 | 0.0016 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 34 | 12 | 8408 | 2596 | 0.0026 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 50 | 19 | 11093 | 3156 | 0.0035 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 65 | 26 | 13731 | 2822 | 0.0038 | 1 | 1 | 0 |
| 5 | 12-06T00:00 | 80 | 32 | 16332 | 3345 | 0.0046 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 39 | 18741 | 4557 | 0.0057 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 21100 | 4549 | 0.0061 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 55 | 20935 | 4583 | 0.0061 | 1 | 1 | 0 |
| 9 | 12-10T00:00 | 101 | 58 | 20006 | 3357 | 0.0053 | 0 | 0 | 0 |
| 10 | 12-10T15:58 | 101 | 64 | 20182 | 3120 | 0.0053 | 0 | 0 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2575 + 172.2 × tickets, output ≈ 1368 + 26.16 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 11013 | 2649 | 0.012 | 0.012 |
| 50 | 350 | 1.00 | 62850 | 10522 | 0.058 | 0.058 |
| 200 | 1400 | 1.00 | 243674 | 37986 | 0.217 | 0.217 |

## Every proposal

- pass 2 **applied** split T-023[G-gls-de-labels]: Not a label failure: this ticket describes the GLS Germany screen forcing a return to the order list after each action. Different symptom, so it leaves the GLS label cluster and stands alone. (evidence T-023[G-gls-de-labels]) WARN T-023 was joined on hard evidence: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99
- pass 2 **applied** move T-032[G-gls-de-labels] -> C1: Same GLS Germany label failure: no label and no tracking number for a German shipment (Ulm), matching the Quai Brumel and Clos Tilve reports. A roll change did not fix it, so it is not a local printer fault. (evidence T-032[G-gls-de-labels], T-001[G-gls-de-labels], T-003[G-gls-de-labels])
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C15: Same Colissimo US duty-paid label failure: the customer's Boston shipment asks for sender data again on confirmation, matching the 'sender identifier required' cluster. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 8 **applied** split T-019[G-gls-de-labels], T-026[G-gls-de-labels]: Vague 'still blocked' follow-ups for orders LV-7681 and VP-5984 name no GLS or Germany problem; they were pulled into the GLS Germany label outage only by the follow-up flag, so each goes back alone until its own cause is known. (evidence T-019[G-gls-de-labels], T-026[G-gls-de-labels]) WARN T-019 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-008; score 6.98; T-026 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-012; score 6.98
