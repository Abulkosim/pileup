# fixture-tiered-haiku

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0019 fresh, $0.1604 including cached (2 fresh calls, 17 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 16 |
| B-cubed P / R / F1 | 100.0 / 100.0 / **100.0** |
| pairwise P / R | 100.0 / 100.0 |
| groups recovered | 4 / 4 |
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

Slow piles (first to last ticket >= 24h): B-cubed recall 100.0 over 7 tickets. Fast piles: 100.0 over 4 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-gls-it | 2 | 26 | slow | 100.0 | 100.0 | yes |
| G-eori | 2 | 1 | fast | 100.0 | 100.0 | yes |
| G-shopify | 2 | 1 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls (5; split 5): GLS Germany API returns 503
- recovered G-gls-it (2; split 2): GLS Italy tracking feed stale
- recovered G-eori (2; split 2): Colissimo US DDP labels need sender EORI
- recovered G-shopify (2; split 2): Shopify connector stopped importing orders

## False merges (0)

## Missed joins (0)

## Reconcile passes (claude-haiku-5-5)

2 passes, 9033 input and 846 output tokens in total; CLI cost $0.0019 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 12 | 7 | 4240 | 342 | 0.0010 | 0 | 0 | 0 |
| 2 | 12-02T11:01 | 16 | 9 | 4793 | 504 | 0.0009 | 0 | 0 | 0 |

Projection at Forge prices, one pass per day over a 7-day window: input ≈ 2581 + 138.3 × tickets, output ≈ -144 + 40.50 × tickets.

| requests/day | tickets in window | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|
| 7 | 49 | 9355 | 1841 | 0.009 | 0.009 |
| 50 | 350 | 50969 | 14031 | 0.061 | 0.061 |
| 200 | 1400 | 196131 | 56556 | 0.239 | 0.239 |

## Every proposal

