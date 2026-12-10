# dev-core-rep2

Method: core. JOIN 5, ASK 1.5. LLM cost this run: $0.0078 fresh, $0.3014 including cached (14 fresh calls, 173 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 93.4 / **96.6** |
| pairwise P / R | 100.0 / 89.1 |
| groups recovered | 7 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 7 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 96.6 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 87.5 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 92.3 | 96.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 43.2 | 55.6 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 24+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 5+3+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (7)

### G-gls-de-labels: main cluster holds 24 (T-001, T-003, T-005, T-008, T-010, T-012, ...)
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +21): score 1.96 [carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: New ticket is a printing failure caused by running out of paper at one station, not the GLS TMS label failure cluster.
  - vs C8 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.95 [follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C16 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms · orders_not_received` (sits in a cluster of 2 with T-018)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0.98 [symptom=order_not_imported]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +21): score 0 [] VETO symptom families disjoint (order_not_imported vs label_failure)
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · orders_not_received · followup` — why: shared: error_signature=orders_not_received, symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006; score 10.69 (sits in a cluster of 2 with T-006)
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 10.69 [error_signature=orders_not_received, symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 4.74 [error_signature=orders_not_received, symptom=order_not_imported, system=shopify]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +21): score 3.99 [follow-up from same requester or org] VETO errors differ (orders_not_received vs unavailable); symptom families disjoint (order_not_imported vs label_failure)

### G-colissimo-us-ddp: main cluster holds 5 (T-038, T-045, T-066, T-071, T-090)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `how_to · Colissimo · US · tms · individual` (alone)
  - vs C14 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 0.71 [carrier=Colissimo, system=tms, carrier_country=US, individual cause likely] VETO one-off symptom (how_to)
  - vs C21 (T-054[one-off]): score -2.01 [symptom=how_to, individual cause likely] VETO one-off symptom (how_to); cluster is one person's problem (all members individual)
  - vs C20 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +5): score -2.01 [system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD); one-off symptom (how_to)
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo · US · tms · sender_identifier_required` (sits in a cluster of 3 with T-076, T-083)
  - vs C14 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.67 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated unsure: Same carrier, country, system and duties-paid label failure, but VP-6162 reports a "sender identifier required" error, which may be a per-account setup issue rather than the cluster's shared failure.
  - vs C22 (T-055[G-colissimo-us-ddp]): score 3.96 [carrier=Colissimo, system=tms, carrier_country=US] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +21): score 1.97 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo · US · tms · shipper_rejected` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.65; adjudicated: Same carrier, US destination, TMS label failure, and the shipper/sender rejection matches the cluster's sender-identifier error. Canada passing suggests a US-specific cause. (sits in a cluster of 3 with T-061, T-083)
  - vs C14 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated no: Cluster failures are customs-panel breaks on US duty-paid Colissimo labels. New ticket reports a shipper rejection, and a Canada label from the same setup succeeded, so the cause looks different.
  - vs C25 (T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] T-083[G-colissimo-us-ddp]): score 4.65 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same carrier, US destination, TMS label failure, and the shipper/sender rejection matches the cluster's sender-identifier error. Canada passing suggests a US-specific cause.
  - vs C22 (T-055[G-colissimo-us-ddp]): score 3.61 [carrier=Colissimo, system=tms, carrier_country=US] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)
- **T-083** [G-colissimo-us-ddp] 12-06T08:23 Bocalume: Colissimo BC-9356 USA DDP `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.73; adjudicated: Same Colissimo US label failure in the TMS, triggered by the DDP sales condition, with nothing shipped; the error text is missing, which is not required. (sits in a cluster of 3 with T-061, T-076)
  - vs C25 (T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] T-083[G-colissimo-us-ddp]): score 4.73 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US label failure in the TMS, triggered by the DDP sales condition, with nothing shipped; the error text is missing, which is not required.
  - vs C14 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.68 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C22 (T-055[G-colissimo-us-ddp]): score 3.33 [carrier=Colissimo, system=tms, carrier_country=US] VETO cluster is a one-off (how_to); cluster is one person's problem (all members individual)
