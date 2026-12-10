# dev-tiered-sonnet-every25

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.3724 fresh, $0.4814 including cached (6 fresh calls, 185 cached; failed calls cost $0.0000).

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

6 passes, 95187 input and 3518 output tokens in total; CLI cost $0.3724 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T08:57 | 25 | 9 | 6932 | 305 | 0.0235 | 0 | 0 | 0 |
| 2 | 12-03T16:02 | 50 | 19 | 11155 | 946 | 0.0468 | 2 | 2 | 0 |
| 3 | 12-05T10:53 | 75 | 28 | 15537 | 530 | 0.0602 | 1 | 1 | 0 |
| 4 | 12-07T08:22 | 100 | 41 | 19828 | 534 | 0.0774 | 0 | 0 | 0 |
| 5 | 12-09T06:57 | 106 | 55 | 21184 | 620 | 0.0837 | 0 | 0 | 0 |
| 6 | 12-10T15:58 | 101 | 63 | 20551 | 583 | 0.0808 | 0 | 0 | 0 |

Projection at Forge prices, a pass every 25 tickets over a full 7-day window: input ≈ 2409 + 176.7 × tickets, output ≈ 519 + 0.88 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 0.28 | 11065 | 562 | 0.028 | 0.008 |
| 50 | 350 | 2.00 | 64239 | 827 | 0.137 | 0.273 |
| 200 | 1400 | 8.00 | 249728 | 1749 | 0.517 | 4.136 |

## Every proposal

- pass 2 **applied** merge C1 + C11: Same GLS Germany label failure: the Ulm parcel (PS-2314) gets no GLS tracking number, so it is not a printer or paper roll fault; T-044 is its follow-up. (evidence T-032[G-gls-de-labels], T-044[G-gls-de-labels], T-003[G-gls-de-labels], T-008[G-gls-de-labels], T-021[G-gls-de-labels])
- pass 2 **applied** move T-050[G-gls-de-labels] -> C1: GLS label to Cologne did not come out, same as earlier in the week: matches the ongoing GLS Germany label failure. (evidence T-050[G-gls-de-labels], T-012[G-gls-de-labels], T-048[G-gls-de-labels])
- pass 3 **applied** move T-055[G-colissimo-us-ddp] -> C14: Same Colissimo US problem: a duty-paid parcel to Boston can't get its label because it keeps asking for sender details ("sender identifier required"). (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
