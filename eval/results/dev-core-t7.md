# dev-core-t7

Method: core. JOIN 5, ASK 1.5. LLM cost this run: $0.0200 fresh, $0.1112 including cached (38 fresh calls, 150 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 98.8 / 96.3 / **97.6** |
| pairwise P / R | 98.5 / 89.5 |
| groups recovered | 8 / 9 |
| false merges (clusters) | 1 (cross-group 1, severe 1) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 3 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 1 | **NO** |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 1 | **NO** |
| B-cubed F1 (normal) | >= 95% | 97.6 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 93.0 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 85.0 | 92.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 80.2 | 88.9 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 23+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 8+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (1)

### Cluster of 8: G-shopify-orders×7, G-gls-de-labels×1
- **T-002** [G-shopify-orders] 12-01T07:51 Loom Vetchlet: Where's web 7743? `order_not_imported · shopify · orders_not_received`
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms · orders_not_received · followup` — why: shared: error_signature=orders_not_received, symptom=order_not_imported; score 3.98; adjudicated: Same Shopify-to-WMS order import failure, same day and window (Dec 1). Different org and site is expected, and the ticket shows no sign of another cause.
- **T-011** [G-shopify-orders] 12-01T12:36 Loom Vetchlet: Fwd: another sale after 7743 `order_not_imported · shopify · orders_not_received · followup` — why: shared: error_signature=orders_not_received, symptom=order_not_imported, system=shopify, follow-up from same requester or org; score 8.95
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · followup` — why: shared: symptom=order_not_imported, system=shopify, follow-up from same requester or org, same order ref as T-006; score 8.74
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — why: shared: follow-up from same requester or org; score 3.99; adjudicated: Same org and site as the cluster, follow-up says "again" and "still blocked" for a Shopify order. "Order blocked" fits the import failure, and no different cause is given.
- **T-022** [G-shopify-orders] 12-02T08:48 Pli Sélive: Shop orders missing from morning wave `order_not_imported · shopify · orders_not_received` — why: shared: error_signature=orders_not_received, symptom=order_not_imported, system=shopify; score 4.99; adjudicated: Same Shopify order-import failure: web orders visible in Shopify but missing from the warehouse, while wholesale uploads still work. Different client is expected.
- **T-027** [G-shopify-orders] 12-02T10:41 Nubrelia: No entra NB-3174 de la tienda `order_not_imported · shopify · orders_not_received` — why: shared: error_signature=orders_not_received, symptom=order_not_imported, system=shopify; score 4.97; adjudicated: Same Shopify order-import failure: paid orders missing from WMS since about 07:30 on Dec 1, matching the cluster's timing. No carrier or other conflicting sign.
- **T-031** [G-shopify-orders] 12-02T13:29 Loom Vetchlet: LV-7776 missed as well `order_not_imported · shopify · orders_not_received · followup` — why: shared: error_signature=orders_not_received, symptom=order_not_imported, system=shopify, follow-up from same requester or org; score 8.96

## Missed joins (3)

### G-gls-de-labels: main cluster holds 23 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — why: shared: follow-up from same requester or org; score 3.99; adjudicated: Same org and site as the cluster, follow-up says "again" and "still blocked" for a Shopify order. "Order blocked" fits the import failure, and no different cause is given. (sits in a cluster of 8 with T-002, T-006, T-011, T-018)
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +5): score 3.99 [follow-up from same requester or org], adjudicated yes: Same org and site as the cluster, follow-up says "again" and "still blocked" for a Shopify order. "Order blocked" fits the import failure, and no different cause is given.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +20): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score -0.01 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +20): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a printer out of paper at one workstation, a local cause. The cluster is a server-side GLS label-generation failure in the TMS.
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C15 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely]

### G-colissimo-us-ddp: main cluster holds 8 (T-038, T-045, T-061, T-066, T-071, T-076, ...)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `how_to · Colissimo · US · tms · individual` (alone)
  - vs C13 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] +5): score 0.71 [carrier=Colissimo, system=tms, carrier_country=US, individual cause likely] VETO one-off symptom (how_to)
  - vs C20 (T-054[one-off]): score -2.01 [symptom=how_to, individual cause likely] VETO one-off symptom (how_to)
  - vs C19 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +5): score -2.01 [system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD); one-off symptom (how_to)
