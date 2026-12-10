# dev-core-t6-ask2.5

Method: core. JOIN 5, ASK 2.5. LLM cost this run: $0.0008 fresh, $0.1105 including cached (3 fresh calls, 185 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 100.0 / 83.2 / **90.9** |
| pairwise P / R | 100.0 / 66.2 |
| groups recovered | 4 / 9 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 17 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 90.9 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 68.2 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 59.0 | 76.0 | no |
| G-shopify-orders | 7 | 30 | slow | 59.2 | 71.4 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 50.6 | 66.7 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 28.0 | 40.0 | no |
| G-dispatch-mail | 5 | 26 | slow | 68.0 | 80.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 52.0 | 60.0 | no |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- **not recovered** G-gls-de-labels (25; split 19+2+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 5+2): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 6+2+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- **not recovered** G-brumel-print (5; split 2+1+1+1): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 4+1): The shipping confirmation email worker stopped processing its queue, including resend requests.
- **not recovered** G-shopify-stock (5; split 3+2): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (0)

## Missed joins (17)

### G-gls-de-labels: main cluster holds 19 (T-001, T-003, T-005, T-008, T-010, T-013, ...)
- **T-012** [G-gls-de-labels] 12-01T13:02 Virepot: commande bloquée VP-5984 `order_blocked · GLS · DE · wms` (sits in a cluster of 2 with T-026)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 2.98 [carrier=GLS, carrier_country=DE], adjudicated no: The cluster is GLS-Germany label failures in the TMS, but this ticket is a WMS order block with a working printer test, a different system and failure kind.
  - vs C3 (T-004[one-off]): score 1.93 [carrier=GLS] VETO cluster is a one-off (address_issue)
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 0.95 [system=wms]
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 3.98 [follow-up from same requester or org], adjudicated unsure: The ticket names no carrier, country, system, or failure type, only "still blocked" and a reference to a prior email. Its site matches T-008 (GLS Kiel), but that alone isn't enough to merge.
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 3.73 [follow-up from same requester or org], adjudicated unsure: Same org and site, but the ticket names no system or carrier and says only "blocked," not missing or not imported. Order LV-7681 predates the cluster's orders, so confirm with the customer.
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 0.74 [symptom=order_blocked]
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked · followup` — why: shared: symptom=order_blocked, follow-up from same requester or org, same order ref as T-012; score 7.71 (sits in a cluster of 2 with T-012)
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 7.71 [symptom=order_blocked, follow-up from same requester or org, same order ref as T-012]
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 3.96 [follow-up from same requester or org]
  - vs C10 (T-019[G-gls-de-labels]): score 0.97 [symptom=order_blocked]
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `printing_failure · GLS · DE · printer` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 2.98 [carrier=GLS, carrier_country=DE], adjudicated no: The new ticket points to a local printer fault (spinning, roll changed, system printer) rather than the TMS-side GLS Germany label failure in the cluster.
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 2.94 [carrier=GLS, carrier_country=DE], adjudicated no: The new ticket is a local label printer jam (printer system, printing failure) after a roll change, not the WMS order-blocked GLS cluster. Different system and kind of failure.
  - vs C13 (T-029[one-off]): score 1.97 [carrier=GLS] VETO countries differ (DE vs CH); cluster is a one-off (address_issue)
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 3.98 [follow-up from same requester or org], adjudicated unsure: The ticket names no carrier, country, system or failure type, only "still waiting" on PS-2314. It may be a follow-up to yesterday's ticket, but nothing ties it to the GLS label cluster.
  - vs C9 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 3.97 [follow-up from same requester or org], adjudicated unsure: Same site as cluster ticket T-041 and a follow-up on PS-2314, but it names no carrier, country, system, or failure type, so the pattern can't be confirmed.
  - vs C14 (T-032[G-gls-de-labels]): score 3.71 [follow-up from same requester or org]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `printing_failure · GLS · DE · printer · followup · individual` (alone)
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 3.57 [carrier=GLS, carrier_country=DE, follow-up from same requester or org, individual cause likely], adjudicated no: The cluster is GLS orders blocked in WMS, but this ticket reports the printer not getting paper at station 3, a local printing problem.
  - vs C9 (T-017[G-gls-it-events] T-025[G-gls-it-events] T-036[G-gls-it-events] +12): score 2.95 [carrier=GLS, follow-up from same requester or org, individual cause likely] VETO countries differ (DE vs IT); symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C14 (T-032[G-gls-de-labels]): score 1.63 [carrier=GLS, symptom=printing_failure, system=printer, carrier_country=DE, individual cause likely]

### G-shopify-orders: main cluster holds 5 (T-002, T-011, T-022, T-027, T-031)
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `order_not_imported · wms · orders_not_received · followup` (sits in a cluster of 2 with T-018)
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 3.98 [error_signature=orders_not_received, symptom=order_not_imported], adjudicated unsure: Same symptom (order missing from WMS pick list), but the ticket never names Shopify, "caisse web" may be a different source, and the extracted system (wms) conflicts with the cluster's shopify.
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 0 [] VETO symptom families disjoint (order_not_imported vs label_failure)
  - vs C3 (T-004[one-off]): score -0.01 [] VETO cluster is a one-off (address_issue)
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `order_not_imported · shopify · followup` — why: shared: symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006; score 7.69 (sits in a cluster of 2 with T-006)
  - vs C4 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 7.69 [symptom=order_not_imported, follow-up from same requester or org, same order ref as T-006]
  - vs C7 (T-012[G-gls-de-labels] T-026[G-gls-de-labels]): score 3.75 [follow-up from same requester or org]
  - vs C2 (T-002[G-shopify-orders] T-011[G-shopify-orders] T-022[G-shopify-orders] +2): score 1.74 [symptom=order_not_imported, system=shopify]

### G-colissimo-us-ddp: main cluster holds 6 (T-038, T-045, T-066, T-071, T-083, T-090)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `how_to · Colissimo · US · tms · individual` (alone)
  - vs C17 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 0.71 [carrier=Colissimo, system=tms, carrier_country=US, individual cause likely] VETO one-off symptom (how_to)
  - vs C25 (T-054[one-off]): score -2.01 [symptom=how_to, individual cause likely] VETO one-off symptom (how_to)
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +5): score -2.01 [system=tms, individual cause likely] VETO carriers differ (Colissimo vs DPD); one-off symptom (how_to)
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo · US · tms · sender_identifier_required` (sits in a cluster of 2 with T-076)
  - vs C17 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 4.67 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated unsure: Same carrier, country, system, duty-paid US label failure, and within the window. But "sender_identifier_required" is a field-validation message that could be an account-specific sender configuration gap, not the shared outage.
  - vs C26 (T-055[G-colissimo-us-ddp]): score 3.96 [carrier=Colissimo, system=tms, carrier_country=US] VETO cluster is a one-off (how_to)
  - vs C1 (T-001[G-gls-de-labels] T-003[G-gls-de-labels] T-005[G-gls-de-labels] +16): score 1.97 [symptom=label_failure, system=tms] VETO carriers differ (Colissimo vs GLS); countries differ (US vs DE)
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo · US · tms · sender_address_rejected` — why: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US; score 4.65; adjudicated: Same pattern as T-061: Colissimo US label refused on the sender side in the TMS, a day apart, with Canada labels passing. The error wording differs (address vs identifier), so confirm with the team. (sits in a cluster of 2 with T-061)
  - vs C17 (T-038[G-colissimo-us-ddp] T-045[G-colissimo-us-ddp] T-066[G-colissimo-us-ddp] +3): score 4.96 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated no: The cluster is a customs-section label failure for US duty-paid parcels. This ticket is a sender-address rejection (sender_address_rejected), and the Canada parcel from the same account passed.
  - vs C29 (T-061[G-colissimo-us-ddp] T-076[G-colissimo-us-ddp]): score 4.65 [carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US], adjudicated yes: Same pattern as T-061: Colissimo US label refused on the sender side in the TMS, a day apart, with Canada labels passing. The error wording differs (address vs identifier), so confirm with the team.
  - vs C26 (T-055[G-colissimo-us-ddp]): score 3.61 [carrier=Colissimo, system=tms, carrier_country=US] VETO cluster is a one-off (how_to)

### G-brumel-print: main cluster holds 2 (T-097, T-109)
- **T-100** [G-brumel-print] 12-07T09:21 Bocalume: Le poste C du débord ne crache plus rien `printing_failure · DPD · printer` (alone)
  - vs C47 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.98 [symptom=printing_failure, system=printer]
  - vs C24 (T-053[G-dpd-parcel-count] T-062[G-dpd-parcel-count] T-069[G-dpd-parcel-count] +5): score 1.96 [carrier=DPD]
  - vs C31 (T-065[one-off]): score 1.1 [carrier=DPD] VETO cluster is a one-off (address_issue)
- **T-105** [G-brumel-print] 12-07T13:05 Fenoufle: Brumel benches B and D queue just climbs `printing_failure · printer` (alone)
  - vs C50 (T-100[G-brumel-print]): score 1.95 [symptom=printing_failure, system=printer]
  - vs C47 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.93 [symptom=printing_failure, system=printer]
  - vs C53 (T-104[one-off]): score 0.99 [symptom=printing_failure]
- **T-114** [G-brumel-print] 12-08T09:06 Virepot: VP-6328 impression bloquée au quai annexe `printing_failure · printer · disk_full` (alone)
  - vs C47 (T-097[G-brumel-print] T-109[G-brumel-print]): score 1.97 [symptom=printing_failure, system=printer]
  - vs C54 (T-105[G-brumel-print]): score 1.72 [symptom=printing_failure, system=printer]
  - vs C50 (T-100[G-brumel-print]): score 1.67 [symptom=printing_failure, system=printer]

### G-dispatch-mail: main cluster holds 4 (T-111, T-116, T-119, T-129)
- **T-123** [G-dispatch-mail] 12-09T06:41 Fenoufle: FB-5210 mail expédié absent `notification_missing · email` (alone)
  - vs C59 (T-111[G-dispatch-mail] T-116[G-dispatch-mail] T-119[G-dispatch-mail] +1): score 1.77 [symptom=notification_missing, system=email]
  - vs C68 (T-122[one-off]): score -0.19 [] VETO symptom families disjoint (notification_missing vs access_problem)
  - vs C67 (T-121[one-off]): score -0.21 []

### G-shopify-stock: main cluster holds 3 (T-127, T-132, T-142)
- **T-124** [G-shopify-stock] 12-09T07:18 Pli Sélive: Shopify vend encore la tasse mousse `stock_mismatch · shopify` (sits in a cluster of 2 with T-136)
  - vs C49 (T-099[one-off]): score 0.35 [symptom=stock_mismatch]
  - vs C69 (T-123[G-dispatch-mail]): score -0.01 [] VETO symptom families disjoint (stock_mismatch vs notification_missing)
  - vs C68 (T-122[one-off]): score -0.2 [] VETO symptom families disjoint (stock_mismatch vs access_problem)
- **T-136** [G-shopify-stock] 12-10T06:32 Pli Sélive: Re PS-MOU-8 maintenant deux ventes en trop `stock_mismatch · shopify · stock_sync_failed · followup` — why: shared: symptom=stock_mismatch, system=shopify, follow-up from same requester or org; score 5.68 (sits in a cluster of 2 with T-124)
  - vs C70 (T-124[G-shopify-stock] T-136[G-shopify-stock]): score 5.68 [symptom=stock_mismatch, system=shopify, follow-up from same requester or org]
  - vs C73 (T-127[G-shopify-stock] T-132[G-shopify-stock] T-142[G-shopify-stock]): score 4.76 [error_signature=stock_sync_failed, symptom=stock_mismatch, system=shopify]
  - vs C75 (T-130[one-off]): score 3.73 [follow-up from same requester or org]
