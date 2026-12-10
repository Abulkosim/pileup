# dev-tiered-opus

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $1.3404 including cached (0 fresh calls, 195 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 98.7 / **99.4** |
| pairwise P / R | 100.0 / 95.4 |
| groups recovered | 9 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 1 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 99.4 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 97.6 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 92.3 | 96.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 24+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (1)

### G-gls-de-labels: main cluster holds 24 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +21): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket says the printer ran out of paper at Cour Luse, a local printer cause. The cluster is a GLS label-generation failure in the TMS, and the earlier Virepot tickets reported the printer test working.
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C16 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

## Reconcile passes (claude-opus-5-5)

10 passes, 146174 input and 8811 output tokens in total; CLI cost $1.2322 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 4807 | 765 | 0.0537 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 34 | 12 | 7788 | 726 | 0.0642 | 1 | 1 | 0 |
| 3 | 12-04T00:00 | 50 | 18 | 10326 | 369 | 0.0774 | 1 | 1 | 0 |
| 4 | 12-05T00:00 | 65 | 24 | 12813 | 747 | 0.1048 | 1 | 1 | 0 |
| 5 | 12-06T00:00 | 80 | 30 | 15270 | 1073 | 0.1310 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 37 | 17548 | 992 | 0.1476 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 47 | 19835 | 1176 | 0.1696 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 53 | 19727 | 1184 | 0.1689 | 0 | 0 | 0 |
| 9 | 12-10T00:00 | 101 | 57 | 18909 | 687 | 0.1524 | 1 | 1 | 0 |
| 10 | 12-10T15:58 | 101 | 64 | 19151 | 1092 | 0.1624 | 0 | 0 | 0 |

Projection at Forge prices, one pass per day over a 7-day window: input ≈ 2221 + 164.2 × tickets, output ≈ 495 + 5.11 × tickets.

| requests/day | tickets in window | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|
| 7 | 49 | 10266 | 746 | 0.056 | 0.056 |
| 50 | 350 | 59689 | 2285 | 0.284 | 0.284 |
| 200 | 1400 | 232092 | 7655 | 1.081 | 1.081 |

## Every proposal

- pass 2 **applied** move T-032[G-gls-de-labels] -> C1: Same GLS Germany label outage: GLS label to Ulm returns no tracking number, changing the roll didn't help, same site already affected (PS-2216) (evidence T-032[G-gls-de-labels], T-008[G-gls-de-labels], T-028[G-gls-de-labels], T-003[G-gls-de-labels])
- pass 3 **applied** move T-050[G-gls-de-labels] -> C1: Same GLS Germany label outage: the GLS label for Cologne won't print at Virepot Cour Luse, 'same as Monday', which is when Virepot's Leipzig GLS order was blocked (evidence T-050[G-gls-de-labels], T-012[G-gls-de-labels], T-026[G-gls-de-labels], T-032[G-gls-de-labels])
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C14: Same Colissimo US duties-paid label failure: the label asks for sender data again on confirm, which matches the 'sender identifier required' error (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 9 **applied** split T-050[G-gls-de-labels]: Local fault, not the GLS Germany label outage: the label printer at station 3 in Cour Luse had no paper, same as Monday (evidence T-050[G-gls-de-labels], T-039[G-gls-de-labels], T-058[G-gls-de-labels]) WARN T-050 was moved by pass 3 (move); this changes it again
