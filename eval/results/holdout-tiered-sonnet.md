# holdout-tiered-sonnet

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.4164 including cached (0 fresh calls, 117 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 90 |
| B-cubed P / R / F1 | 100.0 / 97.9 / **98.9** |
| pairwise P / R | 100.0 / 94.2 |
| groups recovered | 6 / 6 |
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
| B-cubed F1 (normal) | >= 95% | 98.9 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 96.0 over 48 tickets. Fast piles: 100.0 over 2 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-colissimo-us-ddp | 3 | 49 | slow | 100.0 | 100.0 | yes |
| G-dpd-pieces | 3 | 72 | slow | 100.0 | 100.0 | yes |
| G-gls-de-503 | 25 | 52 | slow | 92.3 | 96.0 | yes |
| G-gls-it-tracking | 15 | 95 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 2 | 26 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 2 | 22 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-colissimo-us-ddp (3; split 3): The Colissimo US DDP label request omitted the sender EORI.
- recovered G-dpd-pieces (3; split 3): The DPD consignment exceeded the ten-parcel limit.
- recovered G-gls-de-503 (25; split 24+1): The GLS label service returned 503 for Germany-bound shipments.
- recovered G-gls-it-tracking (15; split 15): The WMS stopped importing GLS tracking events for Italy.
- recovered G-shopify-stock (2; split 2): The Friday closing stock update to Shopify failed for a batch of shops.
- recovered G-dispatch-mail (2; split 2): A stalled mail worker left dispatch notifications queued.

## False merges (0)

## Missed joins (1)

### G-gls-de-503: main cluster holds 24 (T-013, T-014, T-017, T-019, T-021, T-024, ...)
- **T-051** [G-gls-de-503] 12-04T06:11 Miette Polaire: MP-4716 même souci `other · followup` — note: ambiguous follow-up: the org has 6 open threads (C14, C13, C22, C2, C10, C1) and nothing but the org ties this ticket to C14, C13, C22, C2, C10, C1 (alone)
  - vs C14 (T-015[G-gls-it-tracking] T-020[G-gls-it-tracking] T-025[G-gls-it-tracking] +12): score 3.83 [follow-up from same requester or org]
  - vs C13 (T-013[G-gls-de-503] T-014[G-gls-de-503] T-017[G-gls-de-503] +21): score 3.82 [follow-up from same requester or org]
  - vs C22 (T-039[one-off]): score 3.72 [follow-up from same requester or org]

## Reconcile passes (claude-sonnet-5-5)

7 passes, 87180 input and 5271 output tokens in total; CLI cost $0.3507 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 12 | 12 | 4581 | 54 | 0.0116 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 30 | 19 | 7698 | 537 | 0.0289 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 50 | 22 | 11229 | 682 | 0.0445 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 64 | 28 | 13635 | 1148 | 0.0588 | 1 | 1 | 0 |
| 5 | 12-06T00:00 | 73 | 34 | 15142 | 1415 | 0.0675 | 1 | 1 | 0 |
| 6 | 12-07T00:00 | 82 | 40 | 16735 | 583 | 0.0655 | 0 | 0 | 0 |
| 7 | 12-07T16:40 | 90 | 47 | 18160 | 852 | 0.0739 | 0 | 0 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2499 + 173.8 × tickets, output ≈ 157 + 10.40 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 11014 | 667 | 0.029 | 0.029 |
| 50 | 350 | 1.00 | 63322 | 3798 | 0.165 | 0.165 |
| 200 | 1400 | 1.00 | 245792 | 14721 | 0.639 | 0.639 |

## Every proposal

- pass 2 **applied** merge C2 + C18: Same Colissimo US problem: labels are refused when we pay the duties (duties-paid option), at two sites. (evidence T-002[G-colissimo-us-ddp], T-023[G-colissimo-us-ddp])
- pass 2 **applied** merge C4 + C16: Same DPD parcel-count limit: labels fail on consignments over ten parcels (11 and 12 cartons), while smaller ones go through. (evidence T-004[G-dpd-pieces], T-018[G-dpd-pieces]) WARN nothing in the requests’ fields ties them together; only the model says so
- pass 4 **applied** move T-058[G-gls-it-tracking] -> C14: Same GLS Italy tracking failure: GLS shows the Verona parcel delivered, but our returns screen still says waiting for dispatch. (evidence T-058[G-gls-it-tracking], T-020[G-gls-it-tracking], T-046[G-gls-it-tracking], T-054[G-gls-it-tracking]) WARN symptom families disjoint (order_status_wrong vs tracking_not_updating); nothing in the requests’ fields ties them together; only the model says so
- pass 5 **applied** move T-038[G-gls-de-503] -> C13: Likely follow-up to Rookfoil's GLS Germany label failures: "same as the earlier email, still blocked", with order RF-5219 in the same run as affected RF-5210, RF-5214 and RF-5223. (evidence T-038[G-gls-de-503], T-014[G-gls-de-503], T-028[G-gls-de-503], T-052[G-gls-de-503])
