# dev-core-t2

Method: core. JOIN 5, ASK 3. LLM cost this run: $0.0036 fresh, $0.1047 including cached (6 fresh calls, 177 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 75.9 / **86.3** |
| pairwise P / R | 100.0 / 42.1 |
| groups recovered | 3 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 29 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 86.3 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 54.2 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 21.3 | 32.0 | no |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 55.6 | 66.7 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 59.4 | 75.0 | no |
| G-brumel-print | 5 | 25 | slow | 28.0 | 40.0 | no |
| G-dispatch-mail | 5 | 26 | slow | 44.0 | 60.0 | no |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- **not recovered** G-gls-de-labels (25; split 8+7+3+2+2+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 6+3): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- **not recovered** G-dpd-parcel-count (8; split 6+1+1): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- **not recovered** G-brumel-print (5; split 2+1+1+1): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- **not recovered** G-dispatch-mail (5; split 3+1+1): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (29)

### G-gls-de-labels: main cluster holds 8 (T-001, T-003, T-010, T-013, T-023, T-042, ...)
- **T-005** [G-gls-de-labels] 12-01T08:52 Bocalume: Germany bench filling up `order_blocked · GLS · DE · wms` (sits in a cluster of 2 with T-034)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 2.99 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-004[one-off]): score 1.99 [carrier=GLS] VETO cluster is a one-off (address_issue)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score -0.01 []
- **T-008** [G-gls-de-labels] 12-01T10:06 Loom Vetchlet: Reprint gives me nothing either `label_failure · GLS · DE · tms` (sits in a cluster of 7 with T-019, T-021, T-028, T-030)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 4.97 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated unsure: Matches GLS DE TMS label failure pattern, but the ticket lacks a clear failure detail and mentions a missing tracking number, which may be a separate issue.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 2.98 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-004[one-off]): score 1.98 [carrier=GLS] VETO cluster is a one-off (address_issue)
- **T-012** [G-gls-de-labels] 12-01T13:02 Virepot: commande bloquée VP-5984 `order_blocked · GLS · DE · tms` (sits in a cluster of 3 with T-026, T-048)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 3.98 [carrier=GLS, system=tms, carrier_country=DE], adjudicated unsure: Same GLS Germany TMS setup and a blocked order like T-010, but no label error or weighing detail is given, and the printer test passing does not rule the cluster's label fault in or out.
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 3.96 [carrier=GLS, system=tms, carrier_country=DE], adjudicated unsure: Same carrier, country, system, and close timing, but the symptom is "order blocked" with no mention of label or tracking failure. Need to confirm whether a GLS label is missing.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 3.94 [carrier=GLS, symptom=order_blocked, carrier_country=DE]
- **T-015** [G-gls-de-labels] 12-01T17:28 Nubrelia: NB-3098 sin pegatina `label_failure · GLS · DE · tms · individual` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 1.96 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, individual cause likely]
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 1.9 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, individual cause likely]
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 0.94 [carrier=GLS, system=tms, carrier_country=DE, individual cause likely]
- **T-016** [G-gls-de-labels] 12-02T06:42 Pli Sélive: PS-2216 reprise ce matin `other · DE · wms · followup` (alone)
  - vs C10 (T-014[one-off]): score 4.78 [system=wms, follow-up from same requester or org], adjudicated unsure: Same org, site and screen as T-014, but the cluster is one user's view-access request and the new text describes a bin location for Germany, so the link is unclear.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 4.78 [carrier_country=DE, follow-up from same requester or org], adjudicated unsure: The new ticket is a WMS "same screen as yesterday" report with no error text, carrier, or label mention. It mentions Germany and the same site, but the cluster is TMS GLS label failures, so the link can't be confirmed.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 1.7 [system=wms, carrier_country=DE]
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — why: shared: follow-up from same requester or org, same order ref as T-008; score 6.7 (sits in a cluster of 7 with T-008, T-021, T-028, T-030)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 6.7 [follow-up from same requester or org, same order ref as T-008]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 3.73 [follow-up from same requester or org]
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 0.74 [symptom=order_blocked]
- **T-021** [G-gls-de-labels] 12-02T08:27 Bocalume: BC-9137 en attente GLS `label_failure · GLS · DE · tms` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE; score 4.99; adjudicated: Same carrier (GLS DE), TMS label failure, and close timing; only German GLS parcels fail while the France parcel works, pointing to the shared GLS connector. (sits in a cluster of 7 with T-008, T-019, T-028, T-030)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.99 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated yes: Same carrier (GLS DE), TMS label failure, and close timing; only German GLS parcels fail while the France parcel works, pointing to the shared GLS connector.
  - vs C11 (T-015[G-gls-de-labels]): score 4.79 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 4.75 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: symptom=order_blocked, follow-up from same requester or org, same order ref as T-012; score 7.71 (sits in a cluster of 3 with T-012, T-048)
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 7.71 [symptom=order_blocked, follow-up from same requester or org, same order ref as T-012]
  - vs C5 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 3.96 [follow-up from same requester or org]
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 0.65 [symptom=order_blocked]
- **T-028** [G-gls-de-labels] 12-02T11:30 Loom Vetchlet: Add LV-7792 to the German ones `label_failure · GLS · DE · tms · timeout · followup` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, follow-up from same requester or org; score 8.96 (sits in a cluster of 7 with T-008, T-019, T-021, T-030)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 8.96 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, follow-up from same requester or org]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 7.97 [error_signature=unavailable, carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
  - vs C13 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 6.98 [carrier=GLS, system=tms, follow-up from same requester or org] VETO errors differ (unavailable vs tracking_stale); countries differ (DE vs IT); symptom families disjoint (label_failure vs tracking_not_updating)
- **T-030** [G-gls-de-labels] 12-02T12:45 Fenoufle: Commande bloquée FB-4851 `label_failure · GLS · DE · tms` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE; score 4.98; adjudicated: Same GLS Germany label failure in TMS on the same day, with the same symptom (no label for a German GLS parcel). No error signature given, and no separate cause is indicated. (sits in a cluster of 7 with T-008, T-019, T-021, T-028)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.98 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated yes: Same GLS Germany label failure in TMS on the same day, with the same symptom (no label for a German GLS parcel). No error signature given, and no separate cause is indicated.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 4.95 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
  - vs C11 (T-015[G-gls-de-labels]): score 4.73 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer · individual` (sits in a cluster of 2 with T-044)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score -0.02 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score -0.06 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score -0.07 [carrier=GLS, carrier_country=DE, individual cause likely]
- **T-034** [G-gls-de-labels] 12-02T17:06 Bocalume: TR: BC-9162 pas parti `order_blocked · GLS · DE · followup` — why: shared: carrier=GLS, symptom=order_blocked, carrier_country=DE, follow-up from same requester or org; score 7.55 (sits in a cluster of 2 with T-005)
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 7.55 [carrier=GLS, symptom=order_blocked, carrier_country=DE, follow-up from same requester or org]
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 6.94 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C13 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 5.9 [carrier=GLS, follow-up from same requester or org] VETO countries differ (DE vs IT); symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-035** [G-gls-de-labels] 12-03T06:18 Nubrelia: NB-3226 error al sacar etiqueta `label_failure · GLS · DE · tms` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE; score 4.76; adjudicated: GLS Germany (Bonn) label failure in the TMS, with the label still spinning and no sign of a separate cause, fits the cluster's GLS DE label-generation pattern. The error signature is missing, so confidence is moderate. (sits in a cluster of 7 with T-008, T-019, T-021, T-028)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.76 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated yes: GLS Germany (Bonn) label failure in the TMS, with the label still spinning and no sign of a separate cause, fits the cluster's GLS DE label-generation pattern. The error signature is missing, so confidence is moderate.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 4.71 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
  - vs C11 (T-015[G-gls-de-labels]): score 4.49 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
- **T-039** [G-gls-de-labels] 12-03T08:21 Loom Vetchlet: LV-7821 on GLS Germany won't ship `label_failure · GLS · DE · tms` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE; score 4.97; adjudicated: Same org and site, GLS Germany, TMS label failure with no PDF, and the timing matches the cluster (Dec 1–3). Nothing points to a different cause. (sits in a cluster of 7 with T-008, T-019, T-021, T-028)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.97 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated yes: Same org and site, GLS Germany, TMS label failure with no PDF, and the timing matches the cluster (Dec 1–3). Nothing points to a different cause.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 4.68 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
  - vs C11 (T-015[G-gls-de-labels]): score 4.46 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.71 (sits in a cluster of 2 with T-032)
  - vs C17 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 6.71 [follow-up from same requester or org, same order ref as T-032]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 3.98 [follow-up from same requester or org]
  - vs C13 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org]
- **T-048** [G-gls-de-labels] 12-03T14:10 Bocalume: BC-9204 German orders blocked `order_blocked · GLS · DE · tms` — why: shared: carrier=GLS, symptom=order_blocked, system=tms, carrier_country=DE; score 4.61; adjudicated: Same carrier (GLS), country (DE), system (TMS), symptom (order blocked) and timing as the Virepot cluster; the ticket reports GLS-only German orders failing. (sits in a cluster of 3 with T-012, T-026)
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 4.61 [carrier=GLS, symptom=order_blocked, system=tms, carrier_country=DE], adjudicated yes: Same carrier (GLS), country (DE), system (TMS), symptom (order blocked) and timing as the Virepot cluster; the ticket reports GLS-only German orders failing.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 3.94 [carrier=GLS, system=tms, carrier_country=DE]
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 3.92 [carrier=GLS, system=tms, carrier_country=DE]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer problem (out of paper at station 3), not the TMS order_blocked failure. The cluster notes say the printer test works.
  - vs C13 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C17 (T-032[G-gls-de-labels] T-044[G-gls-de-labels]): score 1.92 [carrier=GLS, symptom=printing_failure, system=printer, carrier_country=DE, individual cause likely]

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms` (sits in a cluster of 2 with T-018)
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 1 [system=wms]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0.98 [symptom=order_not_imported]
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · orders_not_received · followup` — why: shared: symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006; score 7.69 (sits in a cluster of 2 with T-006)
  - vs C5 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 7.69 [symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 4.74 [error_signature=orders_not_received, symptom=order_not_imported, system=shopify]
  - vs C9 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 3.75 [follow-up from same requester or org]

### G-colissimo-us-ddp: main cluster holds 6 (T-038, T-045, T-066, T-071, T-083, T-090)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `label_failure · Colissimo · US · tms · individual` (sits in a cluster of 3 with T-061, T-076)
  - vs C20 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 1.71 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US, individual cause likely]
  - vs C26 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score -1.01 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score -1.02 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo · US · tms · sender_identifier_required` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.96; adjudicated: Same Colissimo US label failure in the TMS, same day, and the error "sender_identifier_required" matches the cluster's "asks for sender details" symptom. Different org, so confirm it's a platform-level issue. (sits in a cluster of 3 with T-055, T-076)
  - vs C28 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US label failure in the TMS, same day, and the error "sender_identifier_required" matches the cluster's "asks for sender details" symptom. Different org, so confirm it's a platform-level issue.
  - vs C20 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 4.67 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-010[G-gls-de-labels] +5): score 1.97 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.65; adjudicated: Same Colissimo US TMS label failure: the ticket reports rejection on sender details for a duties-paid US shipment, while Canada works, matching the sender_identifier_required cluster. (sits in a cluster of 3 with T-055, T-061)
  - vs C20 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated no: The cluster is a US customs-section failure, but PS-2418 is rejected on the sender field, a different error. The Canada label from the same account passed.
  - vs C28 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 4.65 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US TMS label failure: the ticket reports rejection on sender details for a duties-paid US shipment, while Canada works, matching the sender_identifier_required cluster.
  - vs C26 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 1.99 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs DPD)

### G-dpd-parcel-count: main cluster holds 6 (T-053, T-062, T-069, T-075, T-095, T-102)
- **T-084** [G-dpd-parcel-count] 12-06T08:59 Pli Sélive: PS-2440 13 colis en plan `label_failure · DPD · tms · parcel_list_invalid` (alone)
  - vs C26 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 3.71 [carrier=DPD, symptom=label_failure, system=tms], adjudicated unsure: Same DPD TMS label failure, same site as T-062, and multi-parcel pattern fits. But its explicit "parcel_list_invalid" error is not recorded in the cluster, so the cause can't be confirmed.
  - vs C20 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 1.99 [symptom=label_failure, system=tms] VETO carriers differ (DPD vs Colissimo)
  - vs C28 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 1.72 [symptom=label_failure, system=tms] VETO carriers differ (DPD vs Colissimo)
- **T-088** [G-dpd-parcel-count] 12-06T11:17 Loom Vetchlet: Another DPD replen stuck LV-8039 `order_blocked · DPD · wms · individual` (alone)
  - vs C32 (T-065[one-off]): score -0.59 [carrier=DPD, system=wms, individual cause likely] VETO cluster is a one-off (address_issue)
  - vs C41 (T-084[G-dpd-parcel-count]): score -1.03 [carrier=DPD, individual cause likely]
  - vs C26 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score -1.33 [carrier=DPD, individual cause likely]

### G-brumel-print: main cluster holds 2 (T-097, T-109)
- **T-100** [G-brumel-print] 12-07T09:21 Bocalume: Le poste C du débord ne crache plus rien `printing_failure · DPD · printer` (alone)
  - vs C50 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.98 [symptom=printing_failure, system=printer] VETO carriers differ (DPD vs GLS)
  - vs C26 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +3): score 1.96 [carrier=DPD]
  - vs C44 (T-088[G-dpd-parcel-count]): score 1.69 [carrier=DPD]
- **T-105** [G-brumel-print] 12-07T13:05 Fenoufle: Brumel benches B and D queue just climbs `printing_failure · Colissimo · printer` (alone)
  - vs C53 (T-100[G-brumel-print]): score 1.95 [symptom=printing_failure, system=printer] VETO carriers differ (Colissimo vs DPD)
  - vs C50 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.93 [symptom=printing_failure, system=printer] VETO carriers differ (Colissimo vs GLS)
  - vs C20 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 1.66 [carrier=Colissimo]
- **T-114** [G-brumel-print] 12-08T09:06 Virepot: VP-6328 impression bloquée au quai annexe `printing_failure · printer · disk_full` (alone)
  - vs C50 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.97 [symptom=printing_failure, system=printer]
  - vs C57 (T-105[G-brumel-print]): score 1.72 [symptom=printing_failure, system=printer]
  - vs C53 (T-100[G-brumel-print]): score 1.67 [symptom=printing_failure, system=printer]

### G-dispatch-mail: main cluster holds 3 (T-111, T-116, T-129)
- **T-119** [G-dispatch-mail] 12-08T13:49 Bocalume: BC-9482 / shipped but no heads-up `notification_missing · email` (alone)
  - vs C62 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-129[G-dispatch-mail]): score 1.95 [symptom=notification_missing, system=email]
  - vs C68 (T-118[one-off]): score -0.02 [] VETO symptom families disjoint (notification_missing vs order_blocked)
  - vs C67 (T-117[one-off]): score -0.04 [] VETO cluster is a one-off (how_to)
- **T-123** [G-dispatch-mail] 12-09T06:41 Fenoufle: FB-5210 mail expédié absent `notification_missing · email` (alone)
  - vs C69 (T-119[G-dispatch-mail]): score 1.77 [symptom=notification_missing, system=email]
  - vs C62 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-129[G-dispatch-mail]): score 1.72 [symptom=notification_missing, system=email]
  - vs C72 (T-122[one-off]): score -0.19 [] VETO symptom families disjoint (notification_missing vs access_problem)
