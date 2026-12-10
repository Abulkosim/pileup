# dev-tiered-opus

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $1.2759 fresh, $1.3840 including cached (11 fresh calls, 183 cached; failed calls cost $2.5269).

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
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +21): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer out of paper at workstation 3 (printing failure), not the GLS label-generation outage in the TMS cluster.
  - vs C8 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

## Reconcile passes (claude-opus-5-5)

10 passes, 147158 input and 10864 output tokens in total; CLI cost $1.2749 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 5217 | 873 | 0.0528 | 1 | 1 | 0 |
| 2 | 12-03T00:00 | 34 | 13 | 0 | 0 | 0.0000 | 0 | 0 | 0 ERROR Error: claude CLI exit 1:  {"duration_api_ms":5273,"stop_reason":"tool_use","ses |
| 3 | 12-04T00:00 | 50 | 20 | 11138 | 1281 | 0.1006 | 3 | 3 | 0 |
| 4 | 12-05T00:00 | 65 | 24 | 13695 | 1024 | 0.1159 | 1 | 1 | 0 |
| 5 | 12-06T00:00 | 80 | 30 | 16296 | 1282 | 0.1419 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 37 | 18705 | 1040 | 0.1563 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 47 | 21064 | 1290 | 0.1802 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 53 | 20903 | 1435 | 0.1818 | 0 | 0 | 0 |
| 9 | 12-10T00:00 | 101 | 57 | 19980 | 1196 | 0.1696 | 1 | 1 | 0 |
| 10 | 12-10T15:58 | 101 | 64 | 20160 | 1443 | 0.1760 | 0 | 0 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2591 + 171.8 × tickets, output ≈ 873 + 4.17 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 11007 | 1077 | 0.066 | 0.066 |
| 50 | 350 | 1.00 | 62708 | 2332 | 0.297 | 0.297 |
| 200 | 1400 | 1.00 | 243061 | 6709 | 1.106 | 1.106 |

## Every proposal

- pass 1 **applied** split T-006[G-shopify-orders]: Virepot's web-shop till orders missing from stock withdrawal is a different customer and possibly a different shop connector; the Shopify import stop at Loom Vetchlet (orders after 7740) doesn't cover it (evidence T-006[G-shopify-orders], T-002[G-shopify-orders], T-011[G-shopify-orders])
- pass 3 **applied** merge C1 + C12: Same GLS Germany label outage: Pli Sélive's Ulm parcel gets no GLS tracking number even after changing the roll, so it's not a printer fault (evidence T-032[G-gls-de-labels], T-044[G-gls-de-labels], T-003[G-gls-de-labels], T-016[G-gls-de-labels])
- pass 3 **applied** merge C2 + C7: Same Shopify order import outage: Virepot's paid Shopify orders since Monday morning are missing from the WMS and re-import returns zero lines (evidence T-006[G-shopify-orders], T-018[G-shopify-orders], T-002[G-shopify-orders], T-027[G-shopify-orders]) WARN T-006 was moved by pass 1 (split); this changes it again
- pass 3 **applied** move T-050[G-gls-de-labels] -> C1: Virepot GLS label to Cologne fails 'same as Monday', which matches their blocked GLS Leipzig order in the Germany label outage (evidence T-050[G-gls-de-labels], T-012[G-gls-de-labels], T-026[G-gls-de-labels])
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C15: Same Colissimo USA duties-paid label failure: the label asks for sender details again, which matches the 'sender identifier required' error in T-061 (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 9 **applied** split T-050[G-gls-de-labels]: Local printer issue (no paper at station 3, same as Monday) at Cour Luse, not the GLS Germany label generation outage (evidence T-050[G-gls-de-labels], T-039[G-gls-de-labels], T-058[G-gls-de-labels]) WARN T-050 was moved by pass 3 (move); this changes it again
