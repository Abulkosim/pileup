# dev-tiered-haiku-s1

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.1307 including cached (0 fresh calls, 195 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 94.1 / **97.0** |
| pairwise P / R | 100.0 / 79.0 |
| groups recovered | 9 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 5 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 97.0 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 88.9 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 64.8 | 80.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 20+1+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (5)

### G-gls-de-labels: main cluster holds 20 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-008; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 6.98 [follow-up from same requester or org, same order ref as T-008]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.99 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score -0.01 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-023** [G-gls-de-labels] 12-02T09:06 Fenoufle: FB-4840 encore une `other · GLS · DE · followup` — why: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 6.99 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C3 (T-004[one-off]): score 5.66 [carrier=GLS, follow-up from same requester or org] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C8 (T-020[one-off]): score 3.99 [follow-up from same requester or org] VETO cluster is one person's problem (all members individual)
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-012; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 6.98 [follow-up from same requester or org, same order ref as T-012]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-042** [G-gls-de-labels] 12-03T09:57 Fenoufle: FB-4923 also waiting `order_blocked · wms · followup` — why: shared: follow-up from same requester or org, same order ref as T-013; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 6.98 [follow-up from same requester or org, same order ref as T-013]
  - vs C16 (T-040[one-off]): score 4.98 [system=wms, follow-up from same requester or org] VETO cluster is one person's problem (all members individual)
  - vs C12 (T-033[one-off]): score 4.75 [system=wms, follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer out of paper at Cour Luse, a site-specific cause. The cluster is a TMS label-generation failure, and the earlier Virepot printer test worked.
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

## Reconcile passes (claude-haiku-5-5)

10 passes, 146448 input and 33008 output tokens in total; CLI cost $0.0213 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 4832 | 1400 | 0.0007 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 34 | 12 | 7813 | 2778 | 0.0015 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 50 | 19 | 10353 | 2629 | 0.0014 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 65 | 26 | 12842 | 2607 | 0.0014 | 1 | 1 | 0 |
| 5 | 12-06T00:00 | 80 | 32 | 15299 | 2267 | 0.0013 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 39 | 17577 | 3325 | 0.0018 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 19864 | 5524 | 0.0030 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 55 | 19756 | 5556 | 0.0030 | 1 | 1 | 0 |
| 9 | 12-10T00:00 | 101 | 58 | 18936 | 3632 | 0.0020 | 1 | 1 | 0 |
| 10 | 12-10T15:58 | 101 | 64 | 19176 | 3290 | 0.0052 | 0 | 0 | 0 |

Projection at Forge prices, one pass per day over a 7-day window: input ≈ 2246 + 164.2 × tickets, output ≈ 938 + 31.29 × tickets.

| requests/day | tickets in window | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|
| 7 | 49 | 10293 | 2472 | 0.011 | 0.011 |
| 50 | 350 | 59724 | 11891 | 0.060 | 0.060 |
| 200 | 1400 | 232160 | 44747 | 0.228 | 0.228 |

## Every proposal

- pass 2 **applied** split T-023[G-gls-de-labels]: FB-4840 describes a screen-navigation problem (must go back to the order list after each action) on the GLS Germany setup, not a GLS label failure. It stands alone until someone confirms it is the same bug. (evidence T-023[G-gls-de-labels]) WARN T-023 was joined on hard evidence: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99
- pass 2 **applied** move T-032[G-gls-de-labels] -> C1: PS-2314 to Ulm: GLS gives no tracking number for a German label, the same symptom as the GLS Germany label outage. The printer spinning may be local, so check it when moving. (evidence T-032[G-gls-de-labels], T-001[G-gls-de-labels], T-003[G-gls-de-labels])
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C15: Same Colissimo US duty-paid fault: the label asks for sender data again at confirmation, matching the 'sender identifier required' and customs-panel failures already in this cluster. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 8 **applied** split T-019[G-gls-de-labels], T-026[G-gls-de-labels]: Vague 'still blocked' follow-ups with no GLS Germany reference, label or shipment detail; nothing ties them to the GLS DE label outage, so they stand alone until more detail arrives. (evidence T-019[G-gls-de-labels], T-026[G-gls-de-labels], T-021[G-gls-de-labels], T-034[G-gls-de-labels]) WARN T-019 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-008; score 6.98; T-026 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-012; score 6.98
- pass 9 **applied** split T-042[G-gls-de-labels]: Not a GLS Germany label fault: the Quai Brumel fire-door cart forced an overflow move, so FB-4923 is blocked by a site layout problem and stays alone. (evidence T-042[G-gls-de-labels], T-035[G-gls-de-labels], T-039[G-gls-de-labels]) WARN T-042 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-013; score 6.98
