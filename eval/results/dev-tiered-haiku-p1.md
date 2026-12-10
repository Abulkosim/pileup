# dev-tiered-haiku

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.1525 including cached (0 fresh calls, 195 cached; failed calls cost $0.0000).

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
- **T-042** [G-gls-de-labels] 12-03T09:57 Fenoufle: FB-4923 also waiting `order_blocked · wms · followup` — why: shared: follow-up from same requester or org, same order ref as T-013; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 6.98 [follow-up from same requester or org, same order ref as T-013]
  - vs C16 (T-040[one-off]): score 4.98 [system=wms, follow-up from same requester or org] VETO cluster is one person's problem (all members individual)
  - vs C12 (T-033[one-off]): score 4.75 [system=wms, follow-up from same requester or org]
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.98 (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 6.98 [follow-up from same requester or org, same order ref as T-032]
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
  - vs C2 (T-002[G-shopify-orders] T-006[G-shopify-orders] T-011[G-shopify-orders] +4): score 3.7 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer out of paper at Cour Luse, a site-specific cause. The cluster is a TMS label-generation failure, and the earlier Virepot printer test worked.
  - vs C7 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

## Reconcile passes (claude-haiku-5-5)

10 passes, 146448 input and 33672 output tokens in total; CLI cost $0.0431 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 6 | 4832 | 1131 | 0.0012 | 0 | 0 | 0 |
| 2 | 12-03T00:00 | 34 | 12 | 7813 | 1966 | 0.0022 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 50 | 19 | 10353 | 3362 | 0.0034 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 65 | 26 | 12842 | 2893 | 0.0037 | 2 | 1 | 1 |
| 5 | 12-06T00:00 | 80 | 32 | 15299 | 3078 | 0.0043 | 0 | 0 | 0 |
| 6 | 12-07T00:00 | 94 | 39 | 17577 | 2968 | 0.0047 | 0 | 0 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 19864 | 4018 | 0.0057 | 0 | 0 | 0 |
| 8 | 12-09T00:00 | 107 | 55 | 19756 | 7341 | 0.0073 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 101 | 58 | 18936 | 3067 | 0.0050 | 2 | 2 | 0 |
| 10 | 12-10T15:58 | 101 | 64 | 19176 | 3848 | 0.0055 | 0 | 0 | 0 |

Projection at Forge prices, one pass per day over a 7-day window: input ≈ 2246 + 164.2 × tickets, output ≈ 756 + 34.58 × tickets.

| requests/day | tickets in window | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|
| 7 | 49 | 10293 | 2451 | 0.011 | 0.011 |
| 50 | 350 | 59724 | 12860 | 0.062 | 0.062 |
| 200 | 1400 | 232160 | 49172 | 0.239 | 0.239 |

## Every proposal

- pass 2 **applied** move T-032[G-gls-de-labels] -> C1: Same GLS Germany label failure: the printer spins and returns control with no label or tracking number for a German parcel (Ulm), matching the Germany label outage in C1. (evidence T-032[G-gls-de-labels], T-001[G-gls-de-labels], T-008[G-gls-de-labels])
- pass 2 **applied** split T-023[G-gls-de-labels]: FB-4840 reports a screen navigation problem (must return to the order list after each action), not a GLS label failure; it does not belong to the Germany label outage. (evidence T-023[G-gls-de-labels]) WARN T-023 was joined on hard evidence: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.99
- pass 4 **rejected** move T-019[G-gls-de-labels] -> C1: Follow-up on LV-7681 (Halle Ormeil, same requester site), the GLS Germany label failure already in C1; 'see previous email' points to the same blocked order. (evidence T-008[G-gls-de-labels], T-019[G-gls-de-labels]) — names ids it was not shown: new_cluster_source_placeholder
- pass 4 **applied** move T-055[G-colissimo-us-ddp] -> C15: Paid/duty-paid Colissimo US shipment asking for sender data again on confirmation: same sender_identifier_required problem as C15 (duty-paid US labels). (evidence T-055[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 8 **applied** split T-019[G-gls-de-labels]: Halle Ormeil 'still blocked' follow-up with no carrier, country or error given; nothing ties it to the GLS Germany label outage, so it stands alone until details arrive. (evidence T-019[G-gls-de-labels]) WARN T-019 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-008; score 6.98
- pass 8 **applied** split T-026[G-gls-de-labels]: Cour Luse order VP-5984 is blocked with no carrier or German destination mentioned; only a repeat of an earlier email, so it does not belong to the GLS Germany label outage. (evidence T-026[G-gls-de-labels]) WARN T-026 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-012; score 6.98
- pass 9 **applied** split T-042[G-gls-de-labels]: Fenoufle order FB-4923 is waiting because a cart blocks the fire door and the lot went to overflow. That is a site hazard, not the GLS Germany label failure. (evidence T-042[G-gls-de-labels]) WARN T-042 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-013; score 6.98
- pass 9 **applied** split T-044[G-gls-de-labels]: Pli Sélive follow-up on PS-2314 gives no symptom, product or carrier detail, so it cannot be tied to the GLS Germany label outage. (evidence T-044[G-gls-de-labels]) WARN T-044 was joined on hard evidence: shared: follow-up from same requester or org, same order ref as T-032; score 6.98
