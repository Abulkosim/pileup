# dev-tiered-haiku

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0474 fresh, $0.1568 including cached (10 fresh calls, 185 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 93.1 / **96.4** |
| pairwise P / R | 100.0 / 75.3 |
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
| B-cubed F1 (normal) | >= 95% | 96.4 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 86.9 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 58.7 | 76.0 | no |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | yes |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- **not recovered** G-gls-de-labels (25; split 19+1+1+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- recovered G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (6)

### G-gls-de-labels: main cluster holds 19 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-008; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 6.98 [follow-up from same requester or org, same order ref as T-008]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.99 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score -0.01 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-023** [G-gls-de-labels] 12-02T09:06 Fenoufle: FB-4840 encore une `other · GLS · DE · followup` — why: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 6.99 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C3 (T-004[one-off]): score 5.66 [carrier=GLS, follow-up from same requester or org] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C8 (T-020[one-off]): score 3.99 [follow-up from same requester or org] VETO cluster is one person's problem (all members individual)
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-012; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 6.98 [follow-up from same requester or org, same order ref as T-012]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.98 [follow-up from same requester or org]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 2.98 [carrier=GLS, carrier_country=DE], adjudicated unsure: Same site and GLS Germany as the cluster, but the ticket reads as a printer problem with a roll change, while also saying GLS gave no tracking number. Check whether a label was generated.
  - vs C10 (T-029[one-off]): score 1.97 [carrier=GLS] VETO countries differ (DE vs CH); cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 1.94 [carrier=GLS] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 6.98 [follow-up from same requester or org, same order ref as T-032]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.7 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer out of paper at Cour Luse, a site-specific cause. The cluster is a TMS label-generation failure, and the earlier Virepot printer test worked.
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

## Reconcile passes (claude-haiku-5-5)

10 passes, 157316 input and 38881 output tokens in total; CLI cost $0.0474 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 5287 | 1244 | 0.0013 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 34 | 12 | 8453 | 2611 | 0.0026 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 50 | 19 | 11138 | 3357 | 0.0036 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 65 | 26 | 13776 | 3209 | 0.0040 | 2 | 2 | 0 |
| 5 | 12-06T00:00 | 80 | 33 | 16415 | 4382 | 0.0051 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 40 | 18824 | 4331 | 0.0056 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 50 | 21183 | 7231 | 0.0075 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 56 | 21296 | 5965 | 0.0069 | 1 | 1 | 0 |
| 9 | 12-10T00:00 | 101 | 59 | 20372 | 3307 | 0.0054 | 1 | 1 | 0 |
| 10 | 12-10T15:58 | 101 | 64 | 20572 | 3244 | 0.0054 | 0 | 0 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2507 + 175.2 × tickets, output ≈ 924 + 39.26 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 11090 | 2848 | 0.013 | 0.013 |
| 50 | 350 | 1.00 | 63813 | 14665 | 0.069 | 0.069 |
| 200 | 1400 | 1.00 | 247732 | 55887 | 0.264 | 0.264 |

## Every proposal

- pass 2 **applied** move T-032[G-gls-de-labels] -> C1: Same GLS Germany label outage: Ulm label gives no tracking number, matching other GLS DE label failures at Clos Tilve and Quai Brumel. The printer symptom is a side effect, not a separate fault. (evidence T-032[G-gls-de-labels], T-003[G-gls-de-labels], T-016[G-gls-de-labels], T-008[G-gls-de-labels])
- pass 2 **applied** split T-023[G-gls-de-labels]: Customer reports a screen navigation problem (must return to the order list after each action), not a GLS label failure. Joined only on carrier, country and follow-up wording, so it stands alone. (evidence T-023[G-gls-de-labels]) WARN T-023 was joined on hard evidence: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C15: Same Colissimo US duty-paid fault: the label asks for sender data again on confirmation for a paid shipment with customs, as in C15. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** new_cluster T-032[G-gls-de-labels], T-044[G-gls-de-labels]: Local label printer at Clos Tilve spins without printing on PS-2314; this is a printer fault, not the GLS Germany label-generation failure in C1. (evidence T-032[G-gls-de-labels], T-044[G-gls-de-labels]) WARN T-032 was moved by pass 2 (move); this changes it again
- pass 8 **applied** split T-019[G-gls-de-labels], T-026[G-gls-de-labels]: Vague follow-ups ('still blocked, see previous email') with no GLS, Germany, or label detail, so nothing ties them to the GLS Germany label outage; each goes back to its own order. (evidence T-019[G-gls-de-labels], T-026[G-gls-de-labels]) WARN T-019 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-008; score 6.98; T-026 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-012; score 6.98
- pass 9 **applied** split T-044[G-gls-de-labels]: T-044 is a vague follow-up on PS-2314 with no symptom, carrier or error details, so nothing ties it to the GLS Germany printing failure; it stays alone. (evidence T-044[G-gls-de-labels], T-032[G-gls-de-labels]) WARN T-044 was moved by pass 4 (new_cluster); this changes it again; T-044 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-032; score 6.98
