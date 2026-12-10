# dev-core-t4

Method: core. JOIN 5, ASK 3. LLM cost this run: $0.1043 fresh, $0.1043 including cached (179 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 84.7 / **91.7** |
| pairwise P / R | 100.0 / 69.8 |
| groups recovered | 6 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 16 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 91.7 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 71.0 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 65.4 | 80.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 50.6 | 55.6 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 78.1 | 87.5 | yes |
| G-brumel-print | 5 | 25 | slow | 28.0 | 40.0 | no |
| G-dispatch-mail | 5 | 26 | slow | 68.0 | 80.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 20+2+2+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 5+4): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 7+1): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- **not recovered** G-brumel-print (5; split 2+1+1+1): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 4+1): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (16)

### G-gls-de-labels: main cluster holds 20 (T-001, T-003, T-005, T-008, T-010, T-013, ...)
- **T-012** [G-gls-de-labels] 12-01T13:02 Virepot: commande bloquée VP-5984 `order_blocked · GLS · DE` (sits in a cluster of 2 with T-026)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 2.98 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-004[one-off]): score 1.93 [carrier=GLS] VETO cluster is a one-off (address_issue)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score -0.01 []
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: symptom=order_blocked, follow-up from same requester or org, same order ref as T-012; score 7.71 (sits in a cluster of 2 with T-012)
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 7.71 [symptom=order_blocked, follow-up from same requester or org, same order ref as T-012]
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 3.96 [follow-up from same requester or org]
  - vs C9 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0 [] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer` (sits in a cluster of 2 with T-044)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 2.98 [carrier=GLS, carrier_country=DE]
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 2.94 [carrier=GLS, carrier_country=DE]
  - vs C12 (T-029[one-off]): score 1.97 [carrier=GLS] VETO countries differ (DE vs CH); cluster is a one-off (address_issue)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.71 (sits in a cluster of 2 with T-032)
  - vs C13 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 6.71 [follow-up from same requester or org, same order ref as T-032]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 3.98 [follow-up from same requester or org]
  - vs C9 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · printer · followup · individual` (alone)
  - vs C9 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.95 [follow-up from same requester or org, individual cause likely] VETO symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C18 (T-043[one-off]): score 0.91 [follow-up from same requester or org, individual cause likely]
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 0.57 [follow-up from same requester or org, individual cause likely]

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms · orders_not_received` (sits in a cluster of 2 with T-018)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0.98 [symptom=order_not_imported]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 0 [] VETO symptom families disjoint (order_not_imported vs label_failure)
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · followup` — why: shared: symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006; score 7.69 (sits in a cluster of 2 with T-006)
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 7.69 [symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006]
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 3.75 [follow-up from same requester or org]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 1.74 [symptom=order_not_imported, system=shopify]

### G-colissimo-us-ddp: main cluster holds 5 (T-038, T-045, T-066, T-071, T-090)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `label_failure · Colissimo · US · tms · individual` (sits in a cluster of 4 with T-061, T-076, T-083)
  - vs C16 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 1.71 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US, individual cause likely]
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +4): score -1.01 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score -1.02 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo · US · tms · sender_identifier_missing` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.96; adjudicated: Same carrier (Colissimo), US destination, TMS label failure, and both involve a missing sender detail at label confirmation. The duties-paid mention doesn't point to a different cause. (sits in a cluster of 4 with T-055, T-076, T-083)
  - vs C24 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] +1): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same carrier (Colissimo), US destination, TMS label failure, and both involve a missing sender detail at label confirmation. The duties-paid mention doesn't point to a different cause.
  - vs C16 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.67 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +17): score 1.97 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.65; adjudicated: Same Colissimo US label failure in the TMS, rejected on sender details, matching the cluster's sender_identifier_missing pattern. The Canada label passing points to the US-specific issue. (sits in a cluster of 4 with T-055, T-061, T-083)
  - vs C16 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated unsure: Same carrier, US destination, TMS and label failure with duties prepaid, but the error is a sender rejection, not the customs-section failure in the cluster. Confirm the error.
  - vs C24 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] +1): score 4.65 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US label failure in the TMS, rejected on sender details, matching the cluster's sender_identifier_missing pattern. The Canada label passing points to the US-specific issue.
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +4): score 1.99 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs DPD)
- **T-083** [G-colissimo-us-ddp] 12-06T08:23 Bocalume: Colissimo BC-9356 USA DDP `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.73; adjudicated: Same Colissimo US label failure in the TMS, failing only under DDP terms like T-061. No sign of a different cause, though the sender_identifier wording is absent. (sits in a cluster of 4 with T-055, T-061, T-076)
  - vs C24 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] +1): score 4.73 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US label failure in the TMS, failing only under DDP terms like T-061. No sign of a different cause, though the sender_identifier wording is absent.
  - vs C16 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.68 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +4): score 1.72 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs DPD)

### G-dpd-parcel-count: main cluster holds 7 (T-053, T-062, T-069, T-075, T-084, T-095, ...)
- **T-088** [G-dpd-parcel-count] 12-06T11:17 Loom Vetchlet: Another DPD replen stuck LV-8039 `order_blocked · DPD · tms` (alone)
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +4): score 2.97 [carrier=DPD, system=tms]
  - vs C28 (T-065[one-off]): score 1.41 [carrier=DPD] VETO cluster is a one-off (address_issue)
  - vs C9 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.99 [system=tms] VETO carriers differ (DPD vs GLS); symptom families disjoint (order_blocked vs tracking_not_updating)

### G-brumel-print: main cluster holds 2 (T-105, T-109)
- **T-097** [G-brumel-print] 12-07T07:42 Fenoufle: Nothing from packing printer B `printing_failure · printer · individual` (alone)
  - vs C26 (T-060[one-off]): score -1.96 [symptom=printing_failure, system=printer, individual cause likely]
  - vs C44 (T-096[one-off]): score -3.01 [individual cause likely] VETO cluster is a one-off (how_to)
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +4): score -3.01 [individual cause likely]
- **T-100** [G-brumel-print] 12-07T09:21 Bocalume: Le poste C du débord ne crache plus rien `printing_failure · DPD · printer · individual` (alone)
  - vs C45 (T-097[G-brumel-print]): score -1.02 [symptom=printing_failure, system=printer, individual cause likely]
  - vs C22 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +4): score -1.04 [carrier=DPD, individual cause likely]
  - vs C39 (T-088[G-dpd-parcel-count]): score -1.31 [carrier=DPD, individual cause likely]
- **T-114** [G-brumel-print] 12-08T09:06 Virepot: VP-6328 impression bloquée au quai annexe `printing_failure · printer · disk_full · individual` (alone)
  - vs C52 (T-105[G-brumel-print] T-109[G-brumel-print]): score -1.03 [symptom=printing_failure, system=printer, individual cause likely]
  - vs C48 (T-100[G-brumel-print]): score -1.33 [symptom=printing_failure, system=printer, individual cause likely]
  - vs C45 (T-097[G-brumel-print]): score -1.35 [symptom=printing_failure, system=printer, individual cause likely]

### G-dispatch-mail: main cluster holds 4 (T-111, T-116, T-123, T-129)
- **T-119** [G-dispatch-mail] 12-08T13:49 Bocalume: BC-9482 / shipped but no heads-up `notification_missing · email` (alone)
  - vs C57 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-123[G-dispatch-mail] +1): score 1.95 [symptom=notification_missing, system=email]
  - vs C63 (T-118[one-off]): score -0.02 [] VETO symptom families disjoint (notification_missing vs order_blocked)
  - vs C62 (T-117[one-off]): score -0.04 [] VETO cluster is a one-off (how_to)
