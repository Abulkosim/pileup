# holdout-twin

Method: twin.  LLM cost this run: $0.1308 fresh, $0.1308 including cached (1 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 90 |
| B-cubed P / R / F1 | 100.0 / 100.0 / **100.0** |
| pairwise P / R | 100.0 / 100.0 |
| groups recovered | 6 / 6 |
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

Slow piles (first to last ticket >= 24h): B-cubed recall 100.0 over 48 tickets. Fast piles: 100.0 over 2 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-colissimo-us-ddp | 3 | 49 | slow | 100.0 | 100.0 | yes |
| G-dpd-pieces | 3 | 72 | slow | 100.0 | 100.0 | yes |
| G-gls-de-503 | 25 | 52 | slow | 100.0 | 100.0 | yes |
| G-gls-it-tracking | 15 | 95 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 2 | 26 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 2 | 22 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-colissimo-us-ddp (3; split 3): The Colissimo US DDP label request omitted the sender EORI.
- recovered G-dpd-pieces (3; split 3): The DPD consignment exceeded the ten-parcel limit.
- recovered G-gls-de-503 (25; split 25): The GLS label service returned 503 for Germany-bound shipments.
- recovered G-gls-it-tracking (15; split 15): The WMS stopped importing GLS tracking events for Italy.
- recovered G-shopify-stock (2; split 2): The Friday closing stock update to Shopify failed for a batch of shops.
- recovered G-dispatch-mail (2; split 2): A stalled mail worker left dispatch notifications queued.

## False merges (0)

## Missed joins (0)
