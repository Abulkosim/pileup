# holdout-baseline

Method: baseline. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.0000 including cached (0 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 90 |
| B-cubed P / R / F1 | 97.8 / 52.0 / **67.9** |
| pairwise P / R | 77.8 / 1.7 |
| groups recovered | 0 / 6 |
| false merges (clusters) | 2 (cross-group 2, severe 2) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 41 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 2 | **NO** |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 2 | **NO** |
| B-cubed F1 (normal) | >= 95% | 67.9 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 12.0 over 48 tickets. Fast piles: 50.0 over 2 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-colissimo-us-ddp | 3 | 49 | slow | 33.3 | 33.3 | no |
| G-dpd-pieces | 3 | 72 | slow | 33.3 | 33.3 | no |
| G-gls-de-503 | 25 | 52 | slow | 5.0 | 8.0 | no |
| G-gls-it-tracking | 15 | 95 | slow | 10.2 | 20.0 | no |
| G-shopify-stock | 2 | 26 | slow | 50.0 | 50.0 | no |
| G-dispatch-mail | 2 | 22 | fast | 50.0 | 50.0 | no |

## Groups

- **not recovered** G-colissimo-us-ddp (3; split 1+1+1): The Colissimo US DDP label request omitted the sender EORI.
- **not recovered** G-dpd-pieces (3; split 1+1+1): The DPD consignment exceeded the ten-parcel limit.
- **not recovered** G-gls-de-503 (25; split 2+2+2+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1): The GLS label service returned 503 for Germany-bound shipments.
- **not recovered** G-gls-it-tracking (15; split 3+2+1+1+1+1+1+1+1+1+1+1): The WMS stopped importing GLS tracking events for Italy.
- **not recovered** G-shopify-stock (2; split 1+1): The Friday closing stock update to Shopify failed for a batch of shops.
- **not recovered** G-dispatch-mail (2; split 1+1): A stalled mail worker left dispatch notifications queued.

## False merges (2)

### Cluster of 2: G-gls-de-503×1, G-gls-it-tracking×1
- **T-052** [G-gls-de-503] 12-04T06:45 Rookfoil Goods: RF-5223 picking lead wants to switch service `other · GLS · timeout`
- **T-058** [G-gls-it-tracking] 12-04T09:33 Rookfoil Goods: RF-8962 looks like we never sent it `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.96

### Cluster of 2: G-gls-de-503×1, G-gls-it-tracking×1
- **T-059** [G-gls-de-503] 12-04T10:18 Quai Papillon: QP-2618 pour Brême `label_failure · GLS`
- **T-074** [G-gls-it-tracking] 12-06T07:09 Quai Papillon: QP-8316 toujours au quai selon la fiche `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.38

## Missed joins (41)

### G-colissimo-us-ddp: main cluster holds 1 (T-002)
- **T-023** [G-colissimo-us-ddp] 12-02T11:07 Miette Polaire: Erreur étiquette MP-7342 `label_failure · Colissimo` (alone)
  - vs C2 (T-002[G-colissimo-us-ddp]): score 2.61 [carrier=Colissimo, symptom=label_failure]
  - vs C18 (T-018[G-dpd-pieces]): score 0.97 [symptom=label_failure] VETO carriers differ (Colissimo vs DPD)
  - vs C4 (T-004[G-dpd-pieces]): score 0.63 [symptom=label_failure] VETO carriers differ (Colissimo vs DPD)
- **T-036** [G-colissimo-us-ddp] 12-03T08:31 Atelier Brumet: label error BR-7380 `label_failure · Colissimo` (alone)
  - vs C22 (T-023[G-colissimo-us-ddp]): score 2.7 [carrier=Colissimo, symptom=label_failure]
  - vs C2 (T-002[G-colissimo-us-ddp]): score 2.32 [carrier=Colissimo, symptom=label_failure]
  - vs C30 (T-033[G-gls-de-503]): score 0.98 [symptom=label_failure]

### G-dpd-pieces: main cluster holds 1 (T-004)
- **T-018** [G-dpd-pieces] 12-02T08:55 Copper Thimble Freight: CT-771 label error `label_failure · DPD` (alone)
  - vs C4 (T-004[G-dpd-pieces]): score 2.66 [carrier=DPD, symptom=label_failure]
  - vs C2 (T-002[G-colissimo-us-ddp]): score 0.64 [symptom=label_failure] VETO carriers differ (DPD vs Colissimo)
  - vs C17 (T-017[G-gls-de-503] T-031[G-gls-de-503]): score -0.01 []
- **T-056** [G-dpd-pieces] 12-04T08:26 Maison Tavelune: Erreur étiquette TV-4461 `label_failure · DPD` (alone)
  - vs C18 (T-018[G-dpd-pieces]): score 2.34 [carrier=DPD, symptom=label_failure]
  - vs C4 (T-004[G-dpd-pieces]): score 2 [carrier=DPD, symptom=label_failure]
  - vs C48 (T-053[one-off]): score 0.98 [symptom=label_failure] VETO carriers differ (DPD vs GLS)

### G-gls-de-503: main cluster holds 2 (T-013, T-021)
- **T-014** [G-gls-de-503] 12-02T07:24 Rookfoil Goods: RF-5210 label? `printing_failure · GLS` (alone)
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score 2 [carrier=GLS]
  - vs C12 (T-012[one-off]): score -0.18 [] VETO carriers differ (GLS vs Chronopost)
  - vs C11 (T-011[one-off]): score -0.2 []
- **T-017** [G-gls-de-503] 12-02T08:33 Atelier Brumet: commande bloquée BR-3902 `order_blocked` (sits in a cluster of 2 with T-031)
  - vs C16 (T-016[one-off]): score -0.01 []
  - vs C15 (T-015[G-gls-it-tracking] T-037[G-gls-it-tracking] T-067[G-gls-it-tracking]): score -0.01 []
  - vs C14 (T-014[G-gls-de-503]): score -0.02 []
- **T-019** [G-gls-de-503] 12-02T09:13 Hebra Nube: HN-6104 no sale la pegatina `other · GLS` (alone)
  - vs C16 (T-016[one-off]): score 1.98 [carrier=GLS]
  - vs C15 (T-015[G-gls-it-tracking] T-037[G-gls-it-tracking] T-067[G-gls-it-tracking]): score 1.98 [carrier=GLS]
  - vs C14 (T-014[G-gls-de-503]): score 1.97 [carrier=GLS]
- **T-024** [G-gls-de-503] 12-02T11:59 Copper Thimble Freight: CT-9540 needs to be on the noon truck `access_problem · GLS · individual` (alone)
  - vs C22 (T-023[G-colissimo-us-ddp]): score -3.01 [individual cause likely] VETO symptom families disjoint (access_problem vs label_failure)
  - vs C21 (T-022[one-off]): score -3.02 [individual cause likely]
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score -3.02 [individual cause likely]
- **T-026** [G-gls-de-503] 12-02T13:22 Quai Papillon: QP-2604 bloquée `order_blocked` (alone)
  - vs C17 (T-017[G-gls-de-503] T-031[G-gls-de-503]): score 0.93 [symptom=order_blocked]
  - vs C24 (T-025[G-gls-it-tracking]): score -0.01 []
  - vs C23 (T-024[G-gls-de-503]): score -0.02 [] VETO symptom families disjoint (order_blocked vs access_problem); cluster is one person's problem (all members individual)
- **T-028** [G-gls-de-503] 12-02T15:17 Rookfoil Goods: Fwd: RF-5214 `other` (alone)
  - vs C26 (T-027[one-off]): score -0.02 []
  - vs C25 (T-026[G-gls-de-503]): score -0.03 []
  - vs C24 (T-025[G-gls-it-tracking]): score -0.04 []
- **T-030** [G-gls-de-503] 12-02T18:28 Miette Polaire: MP-4710 impression HS ? `printing_failure · GLS` (alone)
  - vs C28 (T-029[G-gls-it-tracking]): score 1.97 [carrier=GLS] VETO symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C24 (T-025[G-gls-it-tracking]): score 1.92 [carrier=GLS]
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score 1.89 [carrier=GLS]
- **T-031** [G-gls-de-503] 12-03T06:16 Atelier Brumet: BR-3902 / ce matin pareil `order_blocked · followup` — why: shared: symptom=order_blocked, follow-up from same requester or org, same order ref as T-017; score 7.7 (sits in a cluster of 2 with T-017)
  - vs C17 (T-017[G-gls-de-503] T-031[G-gls-de-503]): score 7.7 [symptom=order_blocked, follow-up from same requester or org, same order ref as T-017]
  - vs C3 (T-003[one-off]): score 3.36 [follow-up from same requester or org]
  - vs C25 (T-026[G-gls-de-503]): score 0.77 [symptom=order_blocked]
- **T-033** [G-gls-de-503] 12-03T07:11 Maison Tavelune: TV-6820 pas d'étiquette `label_failure` (alone)
  - vs C22 (T-023[G-colissimo-us-ddp]): score 0.72 [symptom=label_failure]
  - vs C18 (T-018[G-dpd-pieces]): score 0.69 [symptom=label_failure]
  - vs C4 (T-004[G-dpd-pieces]): score 0.35 [symptom=label_failure]
- **T-035** [G-gls-de-503] 12-03T08:06 Fallow Spindle: FS-3301 just get Retry `other · GLS` (sits in a cluster of 2 with T-044)
  - vs C31 (T-034[one-off]): score 1.99 [carrier=GLS] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 1.98 [carrier=GLS]
  - vs C29 (T-030[G-gls-de-503]): score 1.81 [carrier=GLS]
- **T-038** [G-gls-de-503] 12-03T09:17 Rookfoil Goods: RF-5219 another one `order_blocked · followup` — note: ambiguous follow-up: the org has 4 open threads (C27, C21, C14, C6) and nothing but the org ties this ticket to C27, C21, C14, C6 (alone)
  - vs C27 (T-028[G-gls-de-503]): score 3.75 [follow-up from same requester or org]
  - vs C21 (T-022[one-off]): score 3.69 [follow-up from same requester or org]
  - vs C14 (T-014[G-gls-de-503]): score 3.64 [follow-up from same requester or org]
- **T-040** [G-gls-de-503] 12-03T10:25 Quai Papillon: tjs QP-2604 `other` (alone)
  - vs C25 (T-026[G-gls-de-503]): score 2.71 [same order ref as T-026]
  - vs C35 (T-039[one-off]): score -0.01 []
  - vs C34 (T-038[G-gls-de-503]): score -0.02 []
- **T-041** [G-gls-de-503] 12-03T10:57 Hebra Nube: HN-6111 se queda en blanco `other · GLS · DE` (alone)
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score 2.66 [carrier=GLS, carrier_country=DE]
  - vs C15 (T-015[G-gls-it-tracking] T-037[G-gls-it-tracking] T-067[G-gls-it-tracking]): score 1.97 [carrier=GLS]
  - vs C32 (T-035[G-gls-de-503] T-044[G-gls-de-503]): score 1.96 [carrier=GLS]
- **T-044** [G-gls-de-503] 12-03T12:54 Fallow Spindle: FW: FS-3306 packing copy attached apparently `label_failure · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.93 (sits in a cluster of 2 with T-035)
  - vs C32 (T-035[G-gls-de-503] T-044[G-gls-de-503]): score 5.93 [carrier=GLS, follow-up from same requester or org]
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 5.92 [carrier=GLS, follow-up from same requester or org]
  - vs C2 (T-002[G-colissimo-us-ddp]): score 4.26 [symptom=label_failure, follow-up from same requester or org] VETO carriers differ (GLS vs Colissimo)
- **T-045** [G-gls-de-503] 12-03T13:27 Maison Tavelune: TV-6827 bouton valider `other · GLS` (alone)
  - vs C32 (T-035[G-gls-de-503] T-044[G-gls-de-503]): score 1.99 [carrier=GLS]
  - vs C38 (T-042[G-gls-it-tracking]): score 1.98 [carrier=GLS]
  - vs C37 (T-041[G-gls-de-503]): score 1.97 [carrier=GLS]
- **T-047** [G-gls-de-503] 12-03T15:04 Dépôts Filandre: DF-5611 ça bloque au colis `label_failure · followup` — note: ambiguous follow-up: the org has 2 open threads (C15, C26) and nothing but the org ties this ticket to C15, C26 (alone)
  - vs C15 (T-015[G-gls-it-tracking] T-037[G-gls-it-tracking] T-067[G-gls-it-tracking]): score 3.91 [follow-up from same requester or org]
  - vs C26 (T-027[one-off]): score 3.65 [follow-up from same requester or org]
  - vs C8 (T-008[one-off]): score 3.31 [follow-up from same requester or org] VETO symptom families disjoint (label_failure vs stock_mismatch)
- **T-049** [G-gls-de-503] 12-03T17:22 Copper Thimble Freight: CT-9548 no joy on late shift either `other · GLS · DE` (alone)
  - vs C37 (T-041[G-gls-de-503]): score 2.91 [carrier=GLS, carrier_country=DE]
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score 2.57 [carrier=GLS, carrier_country=DE]
  - vs C41 (T-046[G-gls-it-tracking]): score 1.96 [carrier=GLS] VETO countries differ (DE vs IT)
- **T-051** [G-gls-de-503] 12-04T06:11 Miette Polaire: MP-4716 même souci `other` (alone)
  - vs C45 (T-050[G-gls-it-tracking]): score -0.17 []
  - vs C44 (T-049[G-gls-de-503]): score -0.18 []
  - vs C43 (T-048[one-off]): score -0.2 []
- **T-052** [G-gls-de-503] 12-04T06:45 Rookfoil Goods: RF-5223 picking lead wants to switch service `other · GLS · timeout` (sits in a cluster of 2 with T-058)
  - vs C45 (T-050[G-gls-it-tracking]): score 1.83 [carrier=GLS]
  - vs C44 (T-049[G-gls-de-503]): score 1.81 [carrier=GLS]
  - vs C41 (T-046[G-gls-it-tracking]): score 1.77 [carrier=GLS]
- **T-055** [G-gls-de-503] 12-04T08:08 Dépôts Filandre: DF-5617 urgence tournée nord `other · GLS` (alone)
  - vs C49 (T-054[G-gls-it-tracking]): score 1.99 [carrier=GLS]
  - vs C48 (T-053[one-off]): score 1.99 [carrier=GLS]
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 1.98 [carrier=GLS]
- **T-057** [G-gls-de-503] 12-04T09:01 Fallow Spindle: FS-3312 stuck at print `printing_failure · GLS · http_5xx` (alone)
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 4.97 [error_signature=unavailable, carrier=GLS]
  - vs C50 (T-055[G-gls-de-503]): score 1.99 [carrier=GLS]
  - vs C48 (T-053[one-off]): score 1.97 [carrier=GLS]
- **T-059** [G-gls-de-503] 12-04T10:18 Quai Papillon: QP-2618 pour Brême `label_failure · GLS` (sits in a cluster of 2 with T-074)
  - vs C48 (T-053[one-off]): score 2.96 [carrier=GLS, symptom=label_failure]
  - vs C32 (T-035[G-gls-de-503] T-044[G-gls-de-503]): score 2.7 [carrier=GLS, symptom=label_failure]
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 1.99 [carrier=GLS]
- **T-060** [G-gls-de-503] 12-04T11:37 Maison Tavelune: TV-6833 coincée à l'emballage `other · followup` — note: ambiguous follow-up: the org has 8 open threads (C51, C40, C39, C30, C28, C13, C16, C7) and nothing but the org ties this ticket to C51, C40, C39, C30, C28, C13, C16, C7 (alone)
  - vs C51 (T-056[G-dpd-pieces]): score 3.96 [follow-up from same requester or org]
  - vs C40 (T-045[G-gls-de-503]): score 3.69 [follow-up from same requester or org]
  - vs C39 (T-043[one-off]): score 3.67 [follow-up from same requester or org]

### G-gls-it-tracking: main cluster holds 3 (T-015, T-037, T-067)
- **T-020** [G-gls-it-tracking] 12-02T09:48 Fallow Spindle: FS-8803 says waiting for handover `other · GLS · followup` (sits in a cluster of 2 with T-032)
  - vs C9 (T-009[one-off]): score 3.73 [follow-up from same requester or org]
  - vs C2 (T-002[G-colissimo-us-ddp]): score 3.63 [follow-up from same requester or org] VETO carriers differ (GLS vs Colissimo)
  - vs C19 (T-019[G-gls-de-503]): score 1.99 [carrier=GLS]
- **T-025** [G-gls-it-tracking] 12-02T12:36 Hebra Nube: HN-8420 Milán sin noticias `other · GLS` (alone)
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score 1.97 [carrier=GLS]
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 1.96 [carrier=GLS]
  - vs C19 (T-019[G-gls-de-503]): score 1.95 [carrier=GLS]
- **T-029** [G-gls-it-tracking] 12-02T16:05 Maison Tavelune: Suivi TV-9151 `tracking_not_updating · GLS` (alone)
  - vs C24 (T-025[G-gls-it-tracking]): score 1.95 [carrier=GLS]
  - vs C13 (T-013[G-gls-de-503] T-021[G-gls-de-503]): score 1.92 [carrier=GLS]
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 1.91 [carrier=GLS]
- **T-032** [G-gls-it-tracking] 12-03T06:53 Fallow Spindle: FS-8808 customer chasing their GLS box `other · GLS · IT · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.71 (sits in a cluster of 2 with T-020)
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 5.71 [carrier=GLS, follow-up from same requester or org]
  - vs C9 (T-009[one-off]): score 3.44 [follow-up from same requester or org]
  - vs C2 (T-002[G-colissimo-us-ddp]): score 3.34 [follow-up from same requester or org] VETO carriers differ (GLS vs Colissimo)
- **T-042** [G-gls-it-tracking] 12-03T11:42 Copper Thimble Freight: CT-8570 GLS says delivered in Padua `other · GLS` (alone)
  - vs C37 (T-041[G-gls-de-503]): score 1.99 [carrier=GLS]
  - vs C15 (T-015[G-gls-it-tracking] T-037[G-gls-it-tracking] T-067[G-gls-it-tracking]): score 1.96 [carrier=GLS]
  - vs C32 (T-035[G-gls-de-503] T-044[G-gls-de-503]): score 1.95 [carrier=GLS]
- **T-046** [G-gls-it-tracking] 12-03T14:11 Miette Polaire: MP-8654 / Italie `other · GLS · IT` (alone)
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 2.9 [carrier=GLS, carrier_country=IT]
  - vs C40 (T-045[G-gls-de-503]): score 1.99 [carrier=GLS]
  - vs C32 (T-035[G-gls-de-503] T-044[G-gls-de-503]): score 1.98 [carrier=GLS]
- **T-050** [G-gls-it-tracking] 12-03T18:09 Quai Papillon: QP-8309 pas bougé depuis mardi ? `other · GLS` (alone)
  - vs C44 (T-049[G-gls-de-503]): score 1.99 [carrier=GLS]
  - vs C41 (T-046[G-gls-it-tracking]): score 1.94 [carrier=GLS]
  - vs C40 (T-045[G-gls-de-503]): score 1.93 [carrier=GLS]
- **T-054** [G-gls-it-tracking] 12-04T07:32 Hebra Nube: HN-8425 sale pendiente y ya lo tiene `printing_failure · GLS` (alone)
  - vs C48 (T-053[one-off]): score 1.99 [carrier=GLS]
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 1.99 [carrier=GLS]
  - vs C45 (T-050[G-gls-it-tracking]): score 1.81 [carrier=GLS]
- **T-058** [G-gls-it-tracking] 12-04T09:33 Rookfoil Goods: RF-8962 looks like we never sent it `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.96 (sits in a cluster of 2 with T-052)
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 5.96 [carrier=GLS, follow-up from same requester or org]
  - vs C14 (T-014[G-gls-de-503]): score 5.3 [carrier=GLS, follow-up from same requester or org]
  - vs C34 (T-038[G-gls-de-503]): score 3.66 [follow-up from same requester or org]
- **T-062** [G-gls-it-tracking] 12-04T14:20 Atelier Brumet: BR-8784 on me demande de confirmer le départ `tracking_not_updating · GLS` (alone)
  - vs C28 (T-029[G-gls-it-tracking]): score 2.36 [carrier=GLS, symptom=tracking_not_updating]
  - vs C53 (T-059[G-gls-de-503] T-074[G-gls-it-tracking]): score 1.94 [carrier=GLS] VETO symptom families disjoint (tracking_not_updating vs label_failure)
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 1.93 [carrier=GLS]
- **T-070** [G-gls-it-tracking] 12-05T12:18 Fallow Spindle: FS-8817 too `other · GLS · IT` (alone)
  - vs C41 (T-046[G-gls-it-tracking]): score 2.36 [carrier=GLS, carrier_country=IT]
  - vs C20 (T-020[G-gls-it-tracking] T-032[G-gls-it-tracking]): score 2.26 [carrier=GLS, carrier_country=IT]
  - vs C15 (T-015[G-gls-it-tracking] T-037[G-gls-it-tracking] T-067[G-gls-it-tracking]): score 1.94 [carrier=GLS]
- **T-074** [G-gls-it-tracking] 12-06T07:09 Quai Papillon: QP-8316 toujours au quai selon la fiche `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.38 (sits in a cluster of 2 with T-059)
  - vs C53 (T-059[G-gls-de-503] T-074[G-gls-it-tracking]): score 5.38 [carrier=GLS, follow-up from same requester or org]
  - vs C45 (T-050[G-gls-it-tracking]): score 5.15 [carrier=GLS, follow-up from same requester or org]
  - vs C36 (T-040[G-gls-de-503]): score 3.05 [follow-up from same requester or org]

### G-shopify-stock: main cluster holds 1 (T-066)
- **T-077** [G-shopify-stock] 12-06T09:51 Rookfoil Goods: Shop still has Friday's numbers `other · shopify · followup` — note: ambiguous follow-up: the org has 7 open threads (C61, C47, C34, C27, C21, C14, C6) and nothing but the org ties this ticket to C61, C47, C34, C27, C21, C14, C6 (alone)
  - vs C61 (T-068[one-off]): score 3.66 [follow-up from same requester or org]
  - vs C47 (T-052[G-gls-de-503] T-058[G-gls-it-tracking]): score 3.33 [follow-up from same requester or org]
  - vs C34 (T-038[G-gls-de-503]): score 3 [follow-up from same requester or org]

### G-dispatch-mail: main cluster holds 1 (T-076)
- **T-084** [G-dispatch-mail] 12-07T07:23 Maison Tavelune: Aucun avis de départ reçu `other` (alone)
  - vs C75 (T-083[one-off]): score -0.01 []
  - vs C74 (T-082[one-off]): score -0.19 []
  - vs C73 (T-081[one-off]): score -0.22 []
