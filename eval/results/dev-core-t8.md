# dev-core-t8

Method: core. JOIN 5, ASK 1.5. LLM cost this run: $0.0032 fresh, $0.1085 including cached (6 fresh calls, 178 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 94.0 / **96.9** |
| pairwise P / R | 100.0 / 81.3 |
| groups recovered | 9 / 9 |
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
| B-cubed F1 (normal) | >= 95% | 96.9 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 88.6 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 71.2 | 84.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 80.2 | 88.9 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 21+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 8+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (5)

### G-gls-de-labels: main cluster holds 21 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — note: ambiguous follow-up: the org has 2 open threads (C2, C1) and nothing but the org ties this ticket to C2, C1 (alone)
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.99 [follow-up from same requester or org]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score -0.01 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer` (alone)
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score -0.01 [] VETO symptom families disjoint (printing_failure vs order_not_imported)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score -0.02 []
  - vs C11 (T-029[one-off]): score -0.03 [] VETO cluster is a one-off (address_issue)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — note: ambiguous follow-up: the org has 6 open threads (C1, C7, C12, C2, C11, C6) and nothing but the org ties this ticket to C1, C7, C12, C2, C11, C6 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
  - vs C12 (T-032[G-gls-de-labels]): score 3.71 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` — note: ambiguous follow-up: the org has 2 open threads (C1, C17) and nothing but the org ties this ticket to C1, C17 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +18): score 0.96 [follow-up from same requester or org, individual cause likely]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.95 [follow-up from same requester or org, individual cause likely] VETO symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely]

### G-colissimo-us-ddp: main cluster holds 8 (T-038, T-045, T-061, T-066, T-071, T-076, ...)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `how_to · Colissimo · US · tms · individual` (alone)
  - vs C15 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] +5): score 0.71 [carrier=Colissimo, system=tms, carrier_country=US, individual cause likely] VETO one-off symptom (how_to)
  - vs C23 (T-054[one-off]): score -2.01 [symptom=how_to, individual cause likely] VETO one-off symptom (how_to)
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +5): score -2.01 [system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD); one-off symptom (how_to)
