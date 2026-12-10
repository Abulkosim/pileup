# holdout-core

Method: core. JOIN 5, ASK 1.5. LLM cost this run: $0.0657 fresh, $0.0657 including cached (110 fresh calls, 0 cached; failed calls cost $0.6071).

| metric | value |
|---|---|
| tickets | 90 |
| B-cubed P / R / F1 | 100.0 / 90.8 / **95.2** |
| pairwise P / R | 100.0 / 84.3 |
| groups recovered | 4 / 6 |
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
| B-cubed F1 (normal) | >= 95% | 95.2 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 82.7 over 48 tickets. Fast piles: 100.0 over 2 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-colissimo-us-ddp | 3 | 49 | slow | 55.6 | 66.7 | no |
| G-dpd-pieces | 3 | 72 | slow | 55.6 | 66.7 | no |
| G-gls-de-503 | 25 | 52 | slow | 85.0 | 92.0 | yes |
| G-gls-it-tracking | 15 | 95 | slow | 87.6 | 93.3 | yes |
| G-shopify-stock | 2 | 26 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 2 | 22 | fast | 100.0 | 100.0 | yes |

## Groups

- **not recovered** G-colissimo-us-ddp (3; split 2+1): The Colissimo US DDP label request omitted the sender EORI.
- **not recovered** G-dpd-pieces (3; split 2+1): The DPD consignment exceeded the ten-parcel limit.
- recovered G-gls-de-503 (25; split 23+1+1): The GLS label service returned 503 for Germany-bound shipments.
- recovered G-gls-it-tracking (15; split 14+1): The WMS stopped importing GLS tracking events for Italy.
- recovered G-shopify-stock (2; split 2): The Friday closing stock update to Shopify failed for a batch of shops.
- recovered G-dispatch-mail (2; split 2): A stalled mail worker left dispatch notifications queued.

## False merges (0)

## Missed joins (5)

### G-colissimo-us-ddp: main cluster holds 2 (T-023, T-036)
- **T-002** [G-colissimo-us-ddp] 12-01T07:21 Fallow Spindle: label error FS-7318 `label_failure · Colissimo · US · tms` (alone)
  - vs C1 (T-001[one-off]): score -0.01 [] VETO cluster is a one-off (parcel_damaged_lost); cluster is one person's problem (all members individual)

### G-dpd-pieces: main cluster holds 2 (T-018, T-056)
- **T-004** [G-dpd-pieces] 12-01T08:37 Quai Papillon: label error QP-4408 `label_failure · DPD · tms` (alone)
  - vs C2 (T-002[G-colissimo-us-ddp]): score 1.98 [symptom=label_failure, system=tms] VETO carriers differ (DPD vs Colissimo)
  - vs C3 (T-003[one-off]): score -0.01 [] VETO symptom families disjoint (label_failure vs access_problem); cluster is one person's problem (all members individual)
  - vs C1 (T-001[one-off]): score -0.03 [] VETO cluster is a one-off (parcel_damaged_lost); cluster is one person's problem (all members individual)

### G-gls-de-503: main cluster holds 23 (T-013, T-014, T-017, T-019, T-021, T-024, ...)
- **T-038** [G-gls-de-503] 12-03T09:17 Rookfoil Goods: RF-5219 another one `order_blocked · followup` — note: ambiguous follow-up: the org has 3 open threads (C13, C17, C6) and nothing but the org ties this ticket to C13, C17, C6 (alone)
  - vs C13 (T-013[G-gls-de-503] T-014[G-gls-de-503] T-017[G-gls-de-503] +20): score 3.98 [follow-up from same requester or org]
  - vs C17 (T-022[one-off]): score 3.69 [follow-up from same requester or org]
  - vs C6 (T-006[one-off]): score 3.35 [follow-up from same requester or org]
- **T-051** [G-gls-de-503] 12-04T06:11 Miette Polaire: MP-4716 même souci `other · followup` — note: ambiguous follow-up: the org has 6 open threads (C14, C13, C22, C18, C10, C1) and nothing but the org ties this ticket to C14, C13, C22, C18, C10, C1 (alone)
  - vs C14 (T-015[G-gls-it-tracking] T-020[G-gls-it-tracking] T-025[G-gls-it-tracking] +11): score 3.83 [follow-up from same requester or org]
  - vs C13 (T-013[G-gls-de-503] T-014[G-gls-de-503] T-017[G-gls-de-503] +20): score 3.82 [follow-up from same requester or org]
  - vs C22 (T-039[one-off]): score 3.72 [follow-up from same requester or org]

### G-gls-it-tracking: main cluster holds 14 (T-015, T-020, T-025, T-029, T-032, T-037, ...)
- **T-058** [G-gls-it-tracking] 12-04T09:33 Rookfoil Goods: RF-8962 looks like we never sent it `order_status_wrong · GLS · IT · wms` (alone)
  - vs C24 (T-048[one-off]): score 1.75 [symptom=order_status_wrong, system=wms] VETO cluster is one person's problem (all members individual)
  - vs C23 (T-043[one-off]): score 0.7 [system=wms] VETO symptom families disjoint (order_status_wrong vs access_problem); cluster is one person's problem (all members individual)
  - vs C19 (T-027[one-off]): score 0.4 [system=wms] VETO cluster is a one-off (feature_request); cluster is one person's problem (all members individual)
