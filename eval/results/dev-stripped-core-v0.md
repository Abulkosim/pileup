# dev-stripped-core-v0

Method: core. JOIN 5, ASK 3. LLM cost this run: $0.0067 fresh, $0.1137 including cached (10 fresh calls, 189 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 72.1 / **83.8** |
| pairwise P / R | 100.0 / 35.0 |
| groups recovered | 2 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 33 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed recall (stripped) | >= 90% | 72.1 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 48.7 over 79 tickets. Fast piles: 55.6 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 13.3 | 28.0 | no |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 43.2 | 55.6 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 43.8 | 62.5 | no |
| G-brumel-print | 5 | 25 | slow | 28.0 | 40.0 | no |
| G-dispatch-mail | 5 | 26 | slow | 44.0 | 60.0 | no |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-prestashop-payment | 3 | 5 | fast | 55.6 | 66.7 | no |

## Groups

- **not recovered** G-gls-de-labels (25; split 7+3+3+2+2+1+1+1+1+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 5+3+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- **not recovered** G-dpd-parcel-count (8; split 5+1+1+1): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- **not recovered** G-brumel-print (5; split 2+1+1+1): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- **not recovered** G-dispatch-mail (5; split 3+1+1): The shipping confirmation email worker stopped processing its queue, including resend requests.
- recovered G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- **not recovered** G-prestashop-payment (3; split 2+1): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (33)

### G-gls-de-labels: main cluster holds 7 (T-008, T-019, T-021, T-028, T-030, T-039, ...)
- **T-001** [G-gls-de-labels] 12-01T07:43 Fenoufle: FB-4812 reste sur la balance `label_failure · GLS · DE · tms` (sits in a cluster of 2 with T-003)
  - no open cluster was eligible
- **T-003** [G-gls-de-labels] 12-01T08:04 Pli Sélive: PS-2216 allemagne `label_failure · GLS · DE · tms` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE; score 5 (sits in a cluster of 2 with T-001)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 5 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0 [] VETO symptom families disjoint (label_failure vs order_not_imported)
- **T-005** [G-gls-de-labels] 12-01T08:52 Bocalume: Germany bench filling up `order_blocked · GLS · DE · wms` (sits in a cluster of 2 with T-034)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 2.99 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-004[one-off]): score 1.99 [carrier=GLS] VETO cluster is a one-off (address_issue)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score -0.01 []
- **T-010** [G-gls-de-labels] 12-01T11:24 Fenoufle: Re: FB-4812 `order_blocked · followup` (alone)
  - vs C3 (T-004[one-off]): score 3.96 [follow-up from same requester or org], adjudicated unsure: Same org and site, but the ticket names a different parcel (FB-4812), gives no carrier or address detail, and only says "still on it" about an email I cannot see.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 3.95 [follow-up from same requester or org], adjudicated unsure: Same org and site as T-001, and it refers to a morning email, but it names no carrier or label error and only says "order blocked". I can't confirm the morning email is T-001.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 0.96 [symptom=order_blocked]
- **T-012** [G-gls-de-labels] 12-01T13:02 Virepot: commande bloquée VP-5984 `order_blocked · GLS · DE · tms` (sits in a cluster of 3 with T-026, T-048)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 3.96 [carrier=GLS, system=tms, carrier_country=DE], adjudicated unsure: Same carrier, country, system, and close timing, but the symptom is "order blocked" with no mention of label or tracking failure. Need to confirm whether a GLS label is missing.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 3.94 [carrier=GLS, symptom=order_blocked, carrier_country=DE], adjudicated no: Different system (TMS, not WMS), different org and site, and no parcel-confirmation bounce or error signature. Only the GLS Germany and blocked-order symptoms match.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 3.93 [carrier=GLS, system=tms, carrier_country=DE]
- **T-013** [G-gls-de-labels] 12-01T14:46 Fenoufle: FB-4829 can't close `label_failure · GLS · DE · tms · http_5xx` (sits in a cluster of 3 with T-023, T-035)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.94 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated unsure: Same carrier, country, system and day, and the failure is not user-specific. But the cluster reports missing labels, while this ticket reports an HTTP 5xx on closing, so the link is unconfirmed.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 4.91 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated unsure: Same carrier, country, system, org and time window, but the new ticket shows an explicit HTTP 5xx "service unavailable" while the cluster reports silent no-label returns. Cause unconfirmed.
  - vs C10 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 3.98 [carrier=GLS, system=tms, carrier_country=DE]
- **T-015** [G-gls-de-labels] 12-01T17:28 Nubrelia: NB-3098 sin pegatina `label_failure · GLS · DE · tms · individual` (alone)
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score 1.96 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, individual cause likely]
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 1.9 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, individual cause likely]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 1.87 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE, individual cause likely]
- **T-016** [G-gls-de-labels] 12-02T06:42 Pli Sélive: PS-2216 reprise ce matin `other · DE · wms · followup` (alone)
  - vs C12 (T-014[one-off]): score 4.78 [system=wms, follow-up from same requester or org], adjudicated unsure: Same org, site and screen as T-014, but the cluster is one user's view-access request and the new text describes a bin location for Germany, so the link is unclear.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 4.69 [carrier_country=DE, follow-up from same requester or org], adjudicated unsure: Same site and country as T-003, and a follow-up about the same screen. But the extracted system is WMS, not TMS, and it doesn't mention GLS or a label error, so the cause can't be confirmed.
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 1.7 [system=wms, carrier_country=DE]
- **T-023** [G-gls-de-labels] 12-02T09:06 Fenoufle: FB-4840 encore une `other · GLS · DE · followup` — why: shared: carrier=GLS, carrier_country=DE, follow-up from same requester or org; score 6.75 (sits in a cluster of 3 with T-013, T-035)
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score 6.75 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels]): score 6.65 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C3 (T-004[one-off]): score 5.66 [carrier=GLS, follow-up from same requester or org]
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: symptom=order_blocked, follow-up from same requester or org; score 4.71; adjudicated: Same org, site and order (VP-5984), still blocked and referencing the earlier GLS Leipzig ticket; the follow-up reports the same unresolved block. (sits in a cluster of 3 with T-012, T-048)
  - vs C10 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 4.71 [symptom=order_blocked, follow-up from same requester or org], adjudicated yes: Same org, site and order (VP-5984), still blocked and referencing the earlier GLS Leipzig ticket; the follow-up reports the same unresolved block.
  - vs C5 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 3.96 [follow-up from same requester or org]
  - vs C9 (T-010[G-gls-de-labels]): score 0.68 [symptom=order_blocked]
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer · individual` (alone)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score -0.02 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C10 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score -0.06 [carrier=GLS, carrier_country=DE, individual cause likely]
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score -0.07 [carrier=GLS, carrier_country=DE, individual cause likely]
- **T-034** [G-gls-de-labels] 12-02T17:06 Bocalume: TR: BC-9162 pas parti `order_blocked · GLS · DE · followup` — why: shared: carrier=GLS, symptom=order_blocked, carrier_country=DE, follow-up from same requester or org; score 7.55 (sits in a cluster of 2 with T-005)
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 7.55 [carrier=GLS, symptom=order_blocked, carrier_country=DE, follow-up from same requester or org]
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 6.94 [carrier=GLS, carrier_country=DE, follow-up from same requester or org]
  - vs C15 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 5.9 [carrier=GLS, follow-up from same requester or org] VETO countries differ (DE vs IT); symptom families disjoint (order_blocked vs tracking_not_updating)
- **T-035** [G-gls-de-labels] 12-03T06:18 Nubrelia: NB-3226 error al sacar etiqueta `label_failure · GLS · DE · tms` — why: shared: carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE; score 4.71; adjudicated: Same GLS Germany label failure in the TMS, starting around Dec 1-2, and the spinner that never finishes fits the cluster's 5xx "temporarily unavailable" pattern. The error code is unconfirmed. (sits in a cluster of 3 with T-013, T-023)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.76 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated unsure: Matches the GLS Germany TMS label-failure pattern and rules out a bad address, but the ticket gives no timeout signature, so the cause can't be confirmed.
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score 4.71 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated yes: Same GLS Germany label failure in the TMS, starting around Dec 1-2, and the spinner that never finishes fits the cluster's 5xx "temporarily unavailable" pattern. The error code is unconfirmed.
  - vs C13 (T-015[G-gls-de-labels]): score 4.49 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]
- **T-042** [G-gls-de-labels] 12-03T09:57 Fenoufle: FB-4923 also waiting `order_blocked · wms · followup` (alone)
  - vs C23 (T-040[one-off]): score 4.98 [system=wms, follow-up from same requester or org], adjudicated no: The cluster is a wrong return reason logged on FB-4620. The new ticket is about orders waiting because a DE cart blocks a fire door, a different issue.
  - vs C20 (T-033[one-off]): score 4.75 [system=wms, follow-up from same requester or org], adjudicated no: The cluster is about scanner BR-18 still assigned to an employee on leave. The new ticket describes a DE cart blocking a fire door and an order lot, with no scanner or assignment issue mentioned.
  - vs C16 (T-020[one-off]): score 4.64 [system=wms, follow-up from same requester or org]
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` (alone)
  - vs C15 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org], adjudicated unsure: Same site as T-041 and a follow-up, but it names no carrier, status or tracking symptom, only a reference and "still waiting". Needs the earlier ticket or the parcel details.
  - vs C19 (T-032[G-gls-de-labels]): score 3.71 [follow-up from same requester or org], adjudicated unsure: Same org and site, next day, and the customer says a earlier request is still waiting, but it names no symptom, carrier, or error. PS-2314 is not linked to T-032.
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 3.7 [follow-up from same requester or org]
- **T-048** [G-gls-de-labels] 12-03T14:10 Bocalume: BC-9204 German orders blocked `order_blocked · GLS · DE · tms` — why: shared: carrier=GLS, symptom=order_blocked, system=tms, carrier_country=DE; score 4.61; adjudicated: Same carrier (GLS), country (DE), system (TMS), symptom (order blocked) and timing as the Virepot cluster; the ticket reports GLS-only German orders failing. (sits in a cluster of 3 with T-012, T-026)
  - vs C10 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 4.61 [carrier=GLS, symptom=order_blocked, system=tms, carrier_country=DE], adjudicated yes: Same carrier (GLS), country (DE), system (TMS), symptom (order blocked) and timing as the Virepot cluster; the ticket reports GLS-only German orders failing.
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 3.92 [carrier=GLS, system=tms, carrier_country=DE]
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score 3.89 [carrier=GLS, system=tms, carrier_country=DE]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C10 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 3.96 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The new ticket reports a local printer problem (out of paper at station 3), not the TMS order_blocked failure. The cluster notes say the printer test works.
  - vs C15 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C19 (T-032[G-gls-de-labels]): score 1.63 [carrier=GLS, symptom=printing_failure, system=printer, carrier_country=DE, individual cause likely]
- **T-058** [G-gls-de-labels] 12-04T09:46 Pli Sélive: PS-2370 GLS DE dernier bac `label_failure · GLS · DE · tms` (alone)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 4.97 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated unsure: Carrier, country, system and symptom match the GLS DE label cluster, but the error text is truncated and no timeout is mentioned, so the cause can't be confirmed.
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score 4.62 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE], adjudicated unsure: Same carrier, country, system and timing as the GLS DE cluster, but the error is unknown: the page text is truncated and no HTTP 5xx or unavailable message is shown.
  - vs C13 (T-015[G-gls-de-labels]): score 4.11 [carrier=GLS, symptom=label_failure, system=tms, carrier_country=DE]

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms` (sits in a cluster of 2 with T-018)
  - vs C4 (T-005[G-gls-de-labels] T-034[G-gls-de-labels]): score 1 [system=wms]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 0.98 [symptom=order_not_imported]
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · orders_not_received · followup` — why: shared: symptom=order_not_imported, follow-up from same requester or org; score 4.69; adjudicated: Same org, site, and order VP-6011 as T-006, same not-imported symptom from the Shopify source, and the follow-up says re-import returns zero lines. (sits in a cluster of 2 with T-006)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 4.74 [error_signature=orders_not_received, symptom=order_not_imported, system=shopify], adjudicated unsure: Same Shopify "order not imported" symptom and timing, but it is a different org and site (Virepot, Cour Luse). The cluster may be tenant-specific, so confirm the cause first.
  - vs C5 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 4.69 [symptom=order_not_imported, follow-up from same requester or org], adjudicated yes: Same org, site, and order VP-6011 as T-006, same not-imported symptom from the Shopify source, and the follow-up says re-import returns zero lines.
  - vs C10 (T-012[G-gls-de-labels] T-026[G-gls-de-labels] T-048[G-gls-de-labels]): score 3.75 [follow-up from same requester or org]

### G-colissimo-us-ddp: main cluster holds 5 (T-038, T-045, T-066, T-071, T-083)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `label_failure · Colissimo · US · tms · individual` (sits in a cluster of 3 with T-061, T-076)
  - vs C22 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 1.71 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US, individual cause likely]
  - vs C30 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +2): score -1.01 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD)
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score -1.02 [symptom=label_failure, system=tms, individual cause likely] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo · US · tms · sender_identifier_required` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.96; adjudicated: Same Colissimo US label failure in the TMS, same day, and the error "sender_identifier_required" matches the cluster's "asks for sender details" symptom. Different org, so confirm it's a platform-level issue. (sits in a cluster of 3 with T-055, T-076)
  - vs C32 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US label failure in the TMS, same day, and the error "sender_identifier_required" matches the cluster's "asks for sender details" symptom. Different org, so confirm it's a platform-level issue.
  - vs C22 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.67 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US]
  - vs C34 (T-058[G-gls-de-labels]): score 1.97 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo · US · tms` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.65; adjudicated: Same Colissimo US TMS label failure: the ticket reports rejection on sender details for a duties-paid US shipment, while Canada works, matching the sender_identifier_required cluster. (sits in a cluster of 3 with T-055, T-061)
  - vs C22 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated no: The cluster is a US customs-section failure, but PS-2418 is rejected on the sender field, a different error. The Canada label from the same account passed.
  - vs C32 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 4.65 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same Colissimo US TMS label failure: the ticket reports rejection on sender details for a duties-paid US shipment, while Canada works, matching the sender_identifier_required cluster.
  - vs C30 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +2): score 1.99 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs DPD)
- **T-090** [G-colissimo-us-ddp] 12-06T12:56 Fenoufle: RE FB-4902 toujours en attente `label_failure · Colissimo · tms · eori_missing · followup · individual` (alone)
  - vs C22 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 4.94 [carrier=Colissimo, symptom=label_failure, system=tms, follow-up from same requester or org, individual cause likely], adjudicated unsure: Same org, site, carrier and customs-related label failure, but the new error is "sender customs ID: missing" (eori_missing), not the cluster's customs-section or DDP errors. Could be a connector regression or a separate account EORI setting; needs verification.
  - vs C7 (T-008[G-gls-de-labels] T-019[G-gls-de-labels] T-021[G-gls-de-labels] +4): score 2.25 [symptom=label_failure, system=tms, follow-up from same requester or org, individual cause likely] VETO carriers differ (Colissimo vs GLS); errors differ (eori_missing vs timeout)
  - vs C11 (T-013[G-gls-de-labels] T-023[G-gls-de-labels] T-035[G-gls-de-labels]): score 2 [symptom=label_failure, system=tms, follow-up from same requester or org, individual cause likely] VETO carriers differ (Colissimo vs GLS); errors differ (eori_missing vs http_5xx)

### G-dpd-parcel-count: main cluster holds 5 (T-053, T-062, T-069, T-075, T-102)
- **T-084** [G-dpd-parcel-count] 12-06T08:59 Pli Sélive: PS-2440 13 colis en plan `label_failure · DPD · tms · label_limit_exceeded` (alone)
  - vs C30 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +2): score 3.71 [carrier=DPD, symptom=label_failure, system=tms], adjudicated unsure: Same DPD label failure on multi-parcel TMS shipments and same org as T-062, but its error is label_limit_exceeded, which the cluster never records. Could be a parcel-count or quota limit, so confirm before merging.
  - vs C22 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +2): score 1.99 [symptom=label_failure, system=tms] VETO carriers differ (DPD vs Colissimo)
  - vs C32 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 1.72 [symptom=label_failure, system=tms] VETO carriers differ (DPD vs Colissimo); errors differ (label_limit_exceeded vs sender_identifier_required)
- **T-088** [G-dpd-parcel-count] 12-06T11:17 Loom Vetchlet: Another DPD replen stuck LV-8039 `order_blocked · DPD · wms · individual` (alone)
  - vs C37 (T-065[one-off]): score -0.59 [carrier=DPD, system=wms, individual cause likely] VETO cluster is a one-off (address_issue)
  - vs C46 (T-084[G-dpd-parcel-count]): score -1.03 [carrier=DPD, individual cause likely]
  - vs C30 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +2): score -1.33 [carrier=DPD, individual cause likely]
- **T-095** [G-dpd-parcel-count] 12-07T06:39 Nubrelia: Re NB-3301 `other · followup · individual` (alone)
  - vs C15 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 0.78 [follow-up from same requester or org, individual cause likely]
  - vs C48 (T-087[one-off]): score 0.72 [follow-up from same requester or org, individual cause likely]
  - vs C32 (T-055[G-colissimo-us-ddp] T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 0.42 [follow-up from same requester or org, individual cause likely]

### G-brumel-print: main cluster holds 2 (T-105, T-109)
- **T-097** [G-brumel-print] 12-07T07:42 Fenoufle: Nothing from packing printer B `printing_failure · GLS · printer` (alone)
  - vs C15 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 1.76 [carrier=GLS] VETO symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C47 (T-085[one-off]): score 1.69 [carrier=GLS] VETO cluster is a one-off (address_issue)
  - vs C35 (T-060[one-off]): score 1.04 [symptom=printing_failure, system=printer]
- **T-100** [G-brumel-print] 12-07T09:21 Bocalume: Le poste C du débord ne crache plus rien `printing_failure · DPD · printer` (alone)
  - vs C57 (T-097[G-brumel-print]): score 1.98 [symptom=printing_failure, system=printer] VETO carriers differ (DPD vs GLS)
  - vs C49 (T-088[G-dpd-parcel-count]): score 1.69 [carrier=DPD]
  - vs C46 (T-084[G-dpd-parcel-count]): score 1.66 [carrier=DPD]
- **T-114** [G-brumel-print] 12-08T09:06 Virepot: VP-6328 impression bloquée au quai annexe `printing_failure · printer · disk_full` (alone)
  - vs C64 (T-105[G-brumel-print] T-109[G-brumel-print]): score 1.97 [symptom=printing_failure, system=printer]
  - vs C60 (T-100[G-brumel-print]): score 1.67 [symptom=printing_failure, system=printer]
  - vs C57 (T-097[G-brumel-print]): score 1.65 [symptom=printing_failure, system=printer]

### G-dispatch-mail: main cluster holds 3 (T-111, T-116, T-129)
- **T-119** [G-dispatch-mail] 12-08T13:49 Bocalume: BC-9482 / shipped but no heads-up `notification_missing · email` (alone)
  - vs C69 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-129[G-dispatch-mail]): score 1.95 [symptom=notification_missing, system=email]
  - vs C75 (T-118[one-off]): score -0.02 [] VETO symptom families disjoint (notification_missing vs order_blocked)
  - vs C74 (T-117[one-off]): score -0.04 [] VETO cluster is a one-off (how_to)
- **T-123** [G-dispatch-mail] 12-09T06:41 Fenoufle: FB-5210 mail expédié absent `notification_missing · email` (alone)
  - vs C76 (T-119[G-dispatch-mail]): score 1.77 [symptom=notification_missing, system=email]
  - vs C69 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-129[G-dispatch-mail]): score 1.72 [symptom=notification_missing, system=email]
  - vs C79 (T-122[one-off]): score -0.19 [] VETO symptom families disjoint (notification_missing vs access_problem)

### G-prestashop-payment: main cluster holds 2 (T-137, T-145)
- **T-140** [G-prestashop-payment] 12-10T08:33 Virepot: VP-P6417 commande bloquée `order_blocked · wms` (alone)
  - vs C91 (T-138[one-off]): score 0.99 [system=wms] VETO cluster is a one-off (how_to)
  - vs C89 (T-135[one-off]): score 0.79 [system=wms]
  - vs C88 (T-134[one-off]): score 0.77 [system=wms] VETO cluster is a one-off (how_to)
