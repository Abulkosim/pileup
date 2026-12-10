# dev-core-rep1

Method: core. JOIN 5, ASK 1.5. LLM cost this run: $0.0074 fresh, $0.3697 including cached (12 fresh calls, 173 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 93.3 / **96.5** |
| pairwise P / R | 100.0 / 83.6 |
| groups recovered | 8 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 6 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 96.5 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 87.2 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 78.2 | 88.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 80.2 | 88.9 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 22+2+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 8+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (6)

### G-gls-de-labels: main cluster holds 22 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer · individual` (sits in a cluster of 2 with T-044)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +19): score -0.02 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C11 (T-029[one-off]): score -1.03 [carrier=GLS, individual cause likely] VETO countries differ (DE vs CH); cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C8 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score -1.06 [carrier=GLS, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.71 (sits in a cluster of 2 with T-032)
  - vs C12 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 6.71 [follow-up from same requester or org, same order ref as T-032]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +19): score 3.98 [follow-up from same requester or org]
  - vs C8 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +19): score 1.96 [carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket describes a printing problem with no paper at workstation 3, which looks local. The cluster is a TMS GLS label-generation failure, so the cause differs.
  - vs C8 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.95 [follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms` (sits in a cluster of 2 with T-018)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0.98 [symptom=order_not_imported]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +19): score 0 [] VETO symptom families disjoint (order_not_imported vs label_failure)
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · followup` — why: shared: symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006; score 7.69 (sits in a cluster of 2 with T-006)
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 7.69 [symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +19): score 3.99 [follow-up from same requester or org] VETO symptom families disjoint (order_not_imported vs label_failure)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 1.74 [symptom=order_not_imported, system=shopify]

### G-colissimo-us-ddp: main cluster holds 8 (T-038, T-045, T-061, T-066, T-071, T-076, ...)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `label_failure · Colissimo · US · tms · individual` (alone)
  - vs C15 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] +5): score 1.71 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US, individual cause likely], adjudicated no: The ticket describes a sender-data prompt and a checkbox the user cannot find, not the customs-panel error or flicker in the cluster. It looks like a separate, account-specific form issue.
  - vs C21 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +5): score -1.01 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +19): score -1.02 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
