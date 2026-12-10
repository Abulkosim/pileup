# dev-tiered-sonnet

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.6787 including cached (0 fresh calls, 195 cached; failed calls cost $0.0000).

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

10 passes, 146202 input and 4226 output tokens in total; CLI cost $0.5704 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 4810 | 187 | 0.0211 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 34 | 12 | 7791 | 363 | 0.0285 | 1 | 1 | 0 |
| 3 | 12-04T00:00 | 50 | 18 | 10329 | 431 | 0.0393 | 1 | 1 | 0 |
| 4 | 12-05T00:00 | 65 | 24 | 12816 | 585 | 0.0508 | 1 | 1 | 0 |
| 5 | 12-06T00:00 | 80 | 30 | 15273 | 361 | 0.0584 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 37 | 17551 | 438 | 0.0683 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 47 | 19838 | 420 | 0.0773 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 53 | 19730 | 570 | 0.0783 | 0 | 0 | 0 |
| 9 | 12-10T00:00 | 101 | 57 | 18912 | 368 | 0.0730 | 0 | 0 | 0 |
| 10 | 12-10T15:58 | 101 | 63 | 19152 | 503 | 0.0753 | 0 | 0 | 0 |

Projection at Forge prices, one pass per day over a 7-day window: input ≈ 2224 + 164.2 × tickets, output ≈ 269 + 2.03 × tickets.

| requests/day | tickets in window | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|
| 7 | 49 | 10269 | 369 | 0.024 | 0.024 |
| 50 | 350 | 59690 | 981 | 0.129 | 0.129 |
| 200 | 1400 | 232088 | 3115 | 0.495 | 0.495 |

## Every proposal

- pass 2 **applied** move T-032[G-gls-de-labels] -> C1: Ulm (Germany) GLS parcel gets no tracking number and changing the printer roll did not help: this is the GLS Germany label outage, not a printer fault. (evidence T-032[G-gls-de-labels], T-008[G-gls-de-labels], T-021[G-gls-de-labels], T-028[G-gls-de-labels])
- pass 3 **applied** move T-050[G-gls-de-labels] -> C1: Same GLS Germany label outage: the label for Cologne won't come out, as on Monday, when this site's GLS order to Leipzig was blocked. (evidence T-050[G-gls-de-labels], T-012[G-gls-de-labels], T-026[G-gls-de-labels], T-032[G-gls-de-labels])
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C14: Same Colissimo US duty-paid label failure: the Boston parcel with customs prepaid is stopped on missing sender data, like the 'sender identifier required' error at other sites. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
