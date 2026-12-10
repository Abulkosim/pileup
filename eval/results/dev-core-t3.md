# dev-core-t3

Method: core. JOIN 5, ASK 3. LLM cost this run: $0.0159 fresh, $0.1030 including cached (31 fresh calls, 150 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 81.0 / **89.5** |
| pairwise P / R | 100.0 / 61.0 |
| groups recovered | 3 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 20 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 89.5 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 63.9 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 53.6 | 72.0 | no |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 50.6 | 55.6 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 59.4 | 75.0 | no |
| G-brumel-print | 5 | 25 | slow | 28.0 | 40.0 | no |
| G-dispatch-mail | 5 | 26 | slow | 44.0 | 60.0 | no |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- **not recovered** G-gls-de-labels (25; split 18+2+2+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 5+4): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- **not recovered** G-dpd-parcel-count (8; split 6+1+1): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- **not recovered** G-brumel-print (5; split 2+1+1+1): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- **not recovered** G-dispatch-mail (5; split 3+1+1): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (20)

### G-gls-de-labels: main cluster holds 18 (T-001, T-003, T-008, T-010, T-012, T-013, ...)
- **T-005** [G-gls-de-labels] 12-01T08:52 Bocalume: Germany bench filling up `order_blocked · GLS · DE · wms` (sits in a cluster of 2 with T-034)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 2.99 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-004[one-off]): score 1.99 [carrier=GLS] VETO cluster is a one-off (address_issue)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score -0.01 []
- **T-015** [G-gls-de-labels] 12-01T17:28 Nubrelia: NB-3098 sin pegatina `label_failure · GLS · DE · tms · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 1.96 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, individual cause likely]
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score -0.12 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C3 (T-004[one-off]): score -1.13 [carrier=GLS, individual cause likely] VETO cluster is a one-off (address_issue)
- **T-016** [G-gls-de-labels] 12-02T06:42 Pli Sélive: PS-2216 reprise ce matin `other · DE · wms · followup` (alone)
  - vs C8 (T-014[one-off]): score 4.78 [system=wms, follow-up from same requester or org], adjudicated unsure: Same site, system and "same screen" follow-up suggest the T-014 view problem, but the description (item left in a Germany bin) doesn't describe an access failure, and the symptom is unclear.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 4.78 [carrier_country=DE, follow-up from same requester or org], adjudicated unsure: Same org and site as T-003 and a German shipment, but the extracted system is WMS, not TMS, and the symptom is unclear ("same screen"). Needs the customer to confirm the failure.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 1.7 [system=wms, carrier_country=DE]
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer · individual` (sits in a cluster of 2 with T-044)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score -0.02 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C9 (T-015[G-gls-de-labels]): score -0.29 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score -0.41 [carrier=GLS, carrier_country=DE, individual cause likely]
- **T-034** [G-gls-de-labels] 12-02T17:06 Bocalume: TR: BC-9162 pas parti `order_blocked · GLS · DE · followup` — why: shared: carrier=GLS, symptom=order_blocked, carrier_country=DE, follow-up from same requester or org; score 7.55 (sits in a cluster of 2 with T-005)
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 7.55 [carrier=GLS, symptom=order_blocked, carrier_country=DE, follow-up from same requester or org]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 6.94 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C11 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 5.9 [carrier=GLS, follow-up from same requester or org] VETO countries differ (DE vs IT); symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.71 (sits in a cluster of 2 with T-032)
  - vs C15 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 6.71 [follow-up from same requester or org, same order ref as T-032]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 3.98 [follow-up from same requester or org]
  - vs C11 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The ticket describes a local printer running out of paper ("pas eu le papier") on a printing failure, not the GLS TMS label-generation outage in the cluster.
  - vs C11 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C15 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 1.92 [carrier=GLS, symptom=printing_failure, system=printer, carrier_country=DE, individual cause likely]

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms` (sits in a cluster of 2 with T-018)
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 1 [system=wms]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0.98 [symptom=order_not_imported]
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · orders_not_received · followup` — why: shared: symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006; score 7.69 (sits in a cluster of 2 with T-006)
  - vs C5 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 7.69 [symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 4.74 [error_signature=orders_not_received, symptom=order_not_imported, system=shopify]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 3.77 [follow-up from same requester or org] VETO errors differ (orders_not_received vs unavailable); symptom families disjoint (order_not_imported vs label_failure)

### G-colissimo-us-ddp: main cluster holds 5 (T-038, T-045, T-066, T-071, T-090)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `label_failure · Colissimo · US · tms · individual` (sits in a cluster of 4 with T-061, T-076, T-083)
  - vs C18 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 1.71 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US, individual cause likely]
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score -1.01 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score -1.02 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo · US · tms · sender_identifier_required` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.96; adjudicated: Same carrier (Colissimo), US destination, TMS label failure, same day, and the error is the sender-details prompt the cluster ticket describes. Different client and site are expected. (sits in a cluster of 4 with T-055, T-076, T-083)
  - vs C26 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] +1): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same carrier (Colissimo), US destination, TMS label failure, same day, and the error is the sender-details prompt the cluster ticket describes. Different client and site are expected.
  - vs C18 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.67 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-008[G-gls-de-labels] +15): score 1.97 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.65; adjudicated: Same Colissimo TMS label failure to the US, rejected on sender details, matching the sender_identifier_required cluster. Canada labels pass, which fits the US-lane pattern. (sits in a cluster of 4 with T-055, T-061, T-083)
  - vs C18 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated no: Same carrier and US label failure, but this ticket says it is rejected on the sender field, not the customs section, and the Canada parcel passed. That points to a different cause.
  - vs C26 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] +1): score 4.65 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo TMS label failure to the US, rejected on sender details, matching the sender_identifier_required cluster. Canada labels pass, which fits the US-lane pattern.
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 1.99 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs DPD)
- **T-083** [G-colissimo-us-ddp] 12-06T08:23 Bocalume: Colissimo BC-9356 USA DDP `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.73; adjudicated: Same carrier, US destination, TMS label failure, and DDP duties-paid context as the cluster, from the days after it started. The exact error text is not given, but nothing points to a different cause. (sits in a cluster of 4 with T-055, T-061, T-076)
  - vs C26 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp] +1): score 4.73 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same carrier, US destination, TMS label failure, and DDP duties-paid context as the cluster, from the days after it started. The exact error text is not given, but nothing points to a different cause.
  - vs C18 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.68 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 1.72 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs DPD)

### G-dpd-parcel-count: main cluster holds 6 (T-053, T-062, T-069, T-075, T-084, T-102)
- **T-088** [G-dpd-parcel-count] 12-06T11:17 Loom Vetchlet: Another DPD replen stuck LV-8039 `order_blocked · DPD · wms · individual` (alone)
  - vs C30 (T-065[one-off]): score -0.59 [carrier=DPD, system=wms, individual cause likely] VETO cluster is a one-off (address_issue)
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score -1.03 [carrier=DPD, individual cause likely]
  - vs C40 (T-087[one-off]): score -2.01 [system=wms, individual cause likely] VETO cluster is a one-off (how_to)
- **T-095** [G-dpd-parcel-count] 12-07T06:39 Nubrelia: Re NB-3301 `other · followup · individual` (alone)
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 3.7 [follow-up from same requester or org, same order ref as T-075, individual cause likely], adjudicated unsure: Same org and site as T-075 and says "still the same," but it names no carrier or label failure; the referenced Saturday email isn't in the data. Needs confirmation.
  - vs C11 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.78 [follow-up from same requester or org, individual cause likely]
  - vs C40 (T-087[one-off]): score 0.72 [follow-up from same requester or org, individual cause likely]

### G-brumel-print: main cluster holds 2 (T-097, T-109)
- **T-100** [G-brumel-print] 12-07T09:21 Bocalume: Le poste C du débord ne crache plus rien `printing_failure · DPD · printer` (alone)
  - vs C48 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.98 [symptom=printing_failure, system=printer] VETO carriers differ (DPD vs GLS)
  - vs C41 (T-088[G-dpd-parcel-count]): score 1.69 [carrier=DPD]
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 1.66 [carrier=DPD]
- **T-105** [G-brumel-print] 12-07T13:05 Fenoufle: Brumel benches B and D queue just climbs `printing_failure · Colissimo · printer` (alone)
  - vs C51 (T-100[G-brumel-print]): score 1.95 [symptom=printing_failure, system=printer] VETO carriers differ (Colissimo vs DPD)
  - vs C48 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.93 [symptom=printing_failure, system=printer] VETO carriers differ (Colissimo vs GLS)
  - vs C18 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 1.66 [carrier=Colissimo]
- **T-114** [G-brumel-print] 12-08T09:06 Virepot: VP-6328 impression bloquée au quai annexe `printing_failure · printer · disk_full` (alone)
  - vs C48 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.97 [symptom=printing_failure, system=printer]
  - vs C55 (T-105[G-brumel-print]): score 1.72 [symptom=printing_failure, system=printer]
  - vs C51 (T-100[G-brumel-print]): score 1.67 [symptom=printing_failure, system=printer]

### G-dispatch-mail: main cluster holds 3 (T-111, T-116, T-129)
- **T-119** [G-dispatch-mail] 12-08T13:49 Bocalume: BC-9482 / shipped but no heads-up `notification_missing · email` (alone)
  - vs C60 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-129[G-dispatch-mail]): score 1.95 [symptom=notification_missing, system=email]
  - vs C66 (T-118[one-off]): score -0.02 [] VETO symptom families disjoint (notification_missing vs order_blocked)
  - vs C65 (T-117[one-off]): score -0.04 [] VETO cluster is a one-off (how_to)
- **T-123** [G-dispatch-mail] 12-09T06:41 Fenoufle: FB-5210 mail expédié absent `notification_missing · email` (alone)
  - vs C67 (T-119[G-dispatch-mail]): score 1.77 [symptom=notification_missing, system=email]
  - vs C60 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-129[G-dispatch-mail]): score 1.72 [symptom=notification_missing, system=email]
  - vs C70 (T-122[one-off]): score -0.19 [] VETO symptom families disjoint (notification_missing vs access_problem)
