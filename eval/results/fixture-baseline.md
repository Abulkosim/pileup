# fixture-baseline

Method: baseline. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.0000 including cached (0 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 16 |
| B-cubed P / R / F1 | 100.0 / 87.5 / **93.3** |
| pairwise P / R | 100.0 / 84.6 |
| groups recovered | 2 / 4 |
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
| B-cubed F1 (normal) | >= 95% | 93.3 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 85.7 over 7 tickets. Fast piles: 75.0 over 4 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-gls-it | 2 | 26 | slow | 50.0 | 50.0 | no |
| G-eori | 2 | 1 | fast | 100.0 | 100.0 | yes |
| G-shopify | 2 | 1 | fast | 50.0 | 50.0 | no |

## Groups

- recovered G-gls (5; split 5): GLS Germany API returns 503
- **not recovered** G-gls-it (2; split 1+1): GLS Italy tracking feed stale
- recovered G-eori (2; split 2): Colissimo US DDP labels need sender EORI
- **not recovered** G-shopify (2; split 1+1): Shopify connector stopped importing orders

## False merges (0)

## Missed joins (2)

### G-gls-it: main cluster holds 1 (F-04)
- **F-15** [G-gls-it] 12-02T11:00 Brisa: Suivi GLS Italia fermo `tracking_not_updating · GLS · IT` (alone)
  - vs C2 (F-04[G-gls-it]): score 3.65 [carrier=GLS, symptom=tracking_not_updating, carrier_country=IT]
  - vs C1 (F-01[G-gls] F-02[G-gls] F-03[G-gls] +2): score 1.97 [carrier=GLS] VETO countries differ (IT vs DE); symptom families disjoint (tracking_not_updating vs label_failure)
  - vs C3 (F-05[one-off]): score 1.65 [carrier=GLS] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)

### G-shopify: main cluster holds 1 (F-10)
- **F-11** [G-shopify] 12-01T13:40 Quiet Fox: Shopify orders missing in WMS `other · shopify` (alone)
  - vs C6 (F-10[G-shopify]): score 0.99 [system=shopify]
  - vs C5 (F-09[one-off]): score -0.02 [] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)
  - vs C4 (F-07[G-eori] F-08[G-eori]): score -0.03 []
