# dev-tiered-sonnet-end

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0880 fresh, $0.1973 including cached (1 fresh calls, 185 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 97.5 / **98.8** |
| pairwise P / R | 100.0 / 91.2 |
| groups recovered | 9 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 2 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 98.8 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 95.3 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 85.3 | 92.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 23+2): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (2)

### G-gls-de-labels: main cluster holds 23 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer` (sits in a cluster of 2 with T-044)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +20): score 2.98 [carrier=GLS, carrier_country=DE], adjudicated unsure: Same site and GLS Germany as the cluster, but the ticket reads as a printer problem with a roll change, while also saying GLS gave no tracking number. Check whether a label was generated.
  - vs C10 (T-029[one-off]): score 1.97 [carrier=GLS] VETO countries differ (DE vs CH); cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 1.94 [carrier=GLS] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.71 (sits in a cluster of 2 with T-032)
  - vs C11 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 6.71 [follow-up from same requester or org, same order ref as T-032]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +20): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]

## Reconcile passes (claude-sonnet-5-5)

1 passes, 20553 input and 897 output tokens in total; CLI cost $0.0880 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-10T15:58 | 101 | 65 | 20553 | 897 | 0.0880 | 2 | 2 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 20553 + 0.0 × tickets, output ≈ 897 + 0.00 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 20553 | 897 | 0.050 | 0.050 |
| 50 | 350 | 1.00 | 20553 | 897 | 0.050 | 0.050 |
| 200 | 1400 | 1.00 | 20553 | 897 | 0.050 | 0.050 |

## Every proposal

- pass 1 **applied** move T-055[G-colissimo-us-ddp] -> C14: Same Colissimo US duty-paid label failure: the Boston shipment with customs prepaid keeps asking for sender data and won't confirm. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-076[G-colissimo-us-ddp], T-090[G-colissimo-us-ddp])
- pass 1 **applied** move T-050[G-gls-de-labels] -> C1: GLS label to Cologne again failed to come out, as on Monday: matches the GLS Germany label outage. (evidence T-050[G-gls-de-labels], T-001[G-gls-de-labels], T-021[G-gls-de-labels], T-052[G-gls-de-labels])
