# dev-baseline

Method: baseline. JOIN 5, ASK 1.5. LLM cost this run: $0.0000 fresh, $0.0000 including cached (0 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 94.3 / 53.0 / **67.9** |
| pairwise P / R | 55.6 / 2.9 |
| groups recovered | 0 / 9 |
| false merges (clusters) | 7 (cross-group 5, severe 5) |
| true one-offs placed in incidents | 2 |
| one-off purity | 97.1 |
| missed joins (tickets) | 66 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 5 | **NO** |
| one-offs wrongly attached | <= 2% | 2.9% | **NO** |
| merges between true groups of size >= 3 | 0 | 5 | **NO** |
| B-cubed F1 (normal) | >= 95% | 67.9 | **NO** |

Slow piles (first to last ticket >= 24h): B-cubed recall 13.3 over 79 tickets. Fast piles: 33.3 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 5.3 | 8.0 | no |
| G-shopify-orders | 7 | 30 | slow | 18.4 | 28.6 | no |
| G-gls-it-events | 15 | 104 | slow | 12.0 | 20.0 | no |
| G-colissimo-us-ddp | 9 | 77 | slow | 16.0 | 22.2 | no |
| G-dpd-parcel-count | 8 | 75 | slow | 15.6 | 25.0 | no |
| G-brumel-print | 5 | 25 | slow | 28.0 | 40.0 | no |
| G-dispatch-mail | 5 | 26 | slow | 20.0 | 20.0 | no |
| G-shopify-stock | 5 | 26 | slow | 20.0 | 20.0 | no |
| G-prestashop-payment | 3 | 5 | fast | 33.3 | 33.3 | no |

## Groups

- **not recovered** G-gls-de-labels (25; split 2+2+2+2+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1+1): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 2+1+1+1+1+1): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- **not recovered** G-gls-it-events (15; split 3+2+2+2+1+1+1+1+1+1): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- **not recovered** G-colissimo-us-ddp (9; split 2+2+1+1+1+1+1): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- **not recovered** G-dpd-parcel-count (8; split 2+1+1+1+1+1+1): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- **not recovered** G-brumel-print (5; split 2+1+1+1): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- **not recovered** G-dispatch-mail (5; split 1+1+1+1+1): The shipping confirmation email worker stopped processing its queue, including resend requests.
- **not recovered** G-shopify-stock (5; split 1+1+1+1+1): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- **not recovered** G-prestashop-payment (3; split 1+1+1): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (7)

### Cluster of 4: G-gls-de-labels×1, G-gls-it-events×3
- **T-005** [G-gls-de-labels] 12-01T08:52 Bocalume: Germany bench filling up `other · GLS · DE`
- **T-017** [G-gls-it-events] 12-02T07:03 Bocalume: GLS says delivered, our page says announced `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.69
- **T-059** [G-gls-it-events] 12-04T10:14 Bocalume: BC-9062 still shows at origin `tracking_not_updating · followup` — why: shared: follow-up from same requester or org, same order ref as T-017; score 6.29
- **T-078** [G-gls-it-events] 12-05T14:09 Bocalume: BC-9070 pas de nouvelles sur le lien GLS `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.61

### Cluster of 3: G-gls-de-labels×2, G-gls-it-events×1
- **T-015** [G-gls-de-labels] 12-01T17:28 Nubrelia: NB-3098 sin pegatina `other · GLS`
- **T-035** [G-gls-de-labels] 12-03T06:18 Nubrelia: NB-3226 error al sacar etiqueta `label_failure · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.49
- **T-047** [G-gls-it-events] 12-03T13:43 Nubrelia: NB-3017 sigue como preparado `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.9

### Cluster of 2: G-gls-de-labels×1, one-offs×1
- **T-028** [G-gls-de-labels] 12-02T11:30 Loom Vetchlet: Add LV-7792 to the German ones `label_failure · GLS · timeout`
- **T-085** [one-off] 12-06T09:27 Loom Vetchlet: GLS LV-8014 address correction `printing_failure · GLS · GB · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5

### Cluster of 3: G-gls-de-labels×2, G-gls-it-events×1
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `other · GLS`
- **T-041** [G-gls-it-events] 12-03T09:19 Pli Sélive: Cliente à Turin / PS-2150 `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.74
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.97

### Cluster of 3: G-colissimo-us-ddp×2, G-brumel-print×1
- **T-038** [G-colissimo-us-ddp] 12-03T07:44 Fenoufle: label error FB-4902 `printing_failure · Colissimo · US`
- **T-090** [G-colissimo-us-ddp] 12-06T12:56 Fenoufle: RE FB-4902 toujours en attente `other · Colissimo · followup` — why: shared: carrier=Colissimo, follow-up from same requester or org, same order ref as T-038; score 8
- **T-105** [G-brumel-print] 12-07T13:05 Fenoufle: Brumel benches B and D queue just climbs `label_failure · Colissimo · followup` — why: shared: carrier=Colissimo, follow-up from same requester or org; score 5.66

### Cluster of 2: G-gls-de-labels×1, G-gls-it-events×1
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `other · GLS`
- **T-064** [G-gls-it-events] 12-04T14:56 Virepot: TR VP-5931 GLS Milan `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.7

### Cluster of 2: G-dpd-parcel-count×1, one-offs×1
- **T-053** [G-dpd-parcel-count] 12-04T07:38 Loom Vetchlet: label error LV-7901 `label_failure · DPD`
- **T-065** [one-off] 12-04T16:34 Loom Vetchlet: LV-7890 one digit missing on phone `other · DPD · followup` — why: shared: carrier=DPD, follow-up from same requester or org; score 5.88

## Missed joins (66)

### G-gls-de-labels: main cluster holds 2 (T-001, T-010)
- **T-003** [G-gls-de-labels] 12-01T08:04 Pli Sélive: PS-2216 allemagne `other · GLS · DE` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 2 [carrier=GLS]
  - vs C2 (T-002[G-shopify-orders]): score 0 []
- **T-005** [G-gls-de-labels] 12-01T08:52 Bocalume: Germany bench filling up `other · GLS · DE` (sits in a cluster of 4 with T-017, T-059, T-078)
  - vs C3 (T-003[G-gls-de-labels]): score 2.99 [carrier=GLS, carrier_country=DE]
  - vs C4 (T-004[one-off]): score 1.99 [carrier=GLS] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 1.98 [carrier=GLS]
- **T-008** [G-gls-de-labels] 12-01T10:06 Loom Vetchlet: Reprint gives me nothing either `tracking_not_updating · GLS` (alone)
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 1.98 [carrier=GLS]
  - vs C4 (T-004[one-off]): score 1.98 [carrier=GLS] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C3 (T-003[G-gls-de-labels]): score 1.97 [carrier=GLS]
- **T-012** [G-gls-de-labels] 12-01T13:02 Virepot: commande bloquée VP-5984 `printing_failure · GLS` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 1.98 [carrier=GLS]
  - vs C8 (T-008[G-gls-de-labels]): score 1.96 [carrier=GLS] VETO symptom families disjoint (printing_failure vs tracking_not_updating)
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 1.94 [carrier=GLS]
- **T-013** [G-gls-de-labels] 12-01T14:46 Fenoufle: FB-4829 can't close `access_problem · GLS · individual` (alone)
  - vs C11 (T-012[G-gls-de-labels]): score -3.02 [individual cause likely] VETO symptom families disjoint (access_problem vs printing_failure)
  - vs C10 (T-011[G-shopify-orders]): score -3.03 [individual cause likely]
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score -3.05 [individual cause likely] VETO symptom families disjoint (access_problem vs label_failure)
- **T-015** [G-gls-de-labels] 12-01T17:28 Nubrelia: NB-3098 sin pegatina `other · GLS` (sits in a cluster of 3 with T-035, T-047)
  - vs C11 (T-012[G-gls-de-labels]): score 1.94 [carrier=GLS]
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 1.92 [carrier=GLS]
  - vs C8 (T-008[G-gls-de-labels]): score 1.9 [carrier=GLS]
- **T-016** [G-gls-de-labels] 12-02T06:42 Pli Sélive: PS-2216 reprise ce matin `other · DE` (alone)
  - vs C3 (T-003[G-gls-de-labels]): score 3.69 [carrier_country=DE, same order ref as T-003]
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 0.7 [carrier_country=DE]
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score -0.18 []
- **T-019** [G-gls-de-labels] 12-02T07:55 Loom Vetchlet: LV-7681 again `order_blocked · followup` — note: ambiguous follow-up: the org has 2 open threads (C10, C2) and nothing but the org ties this ticket to C10, C2 (alone)
  - vs C8 (T-008[G-gls-de-labels]): score 6.7 [follow-up from same requester or org, same order ref as T-008] VETO symptom families disjoint (order_blocked vs tracking_not_updating)
  - vs C10 (T-011[G-shopify-orders]): score 3.73 [follow-up from same requester or org]
  - vs C2 (T-002[G-shopify-orders]): score 3.67 [follow-up from same requester or org]
- **T-021** [G-gls-de-labels] 12-02T08:27 Bocalume: BC-9137 en attente GLS `other · GLS` (sits in a cluster of 2 with T-034)
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 1.98 [carrier=GLS]
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 1.79 [carrier=GLS]
  - vs C11 (T-012[G-gls-de-labels]): score 1.73 [carrier=GLS]
- **T-023** [G-gls-de-labels] 12-02T09:06 Fenoufle: FB-4840 encore une `other · GLS · DE` (alone)
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 2.97 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-003[G-gls-de-labels]): score 2.65 [carrier=GLS, carrier_country=DE]
  - vs C18 (T-021[G-gls-de-labels] T-034[G-gls-de-labels]): score 1.99 [carrier=GLS]
- **T-026** [G-gls-de-labels] 12-02T10:13 Virepot: réf VP-5984 `order_blocked` (alone)
  - vs C11 (T-012[G-gls-de-labels]): score 2.71 [same order ref as T-012]
  - vs C16 (T-019[G-gls-de-labels]): score 0.97 [symptom=order_blocked]
  - vs C22 (T-025[G-gls-it-events]): score 0 []
- **T-028** [G-gls-de-labels] 12-02T11:30 Loom Vetchlet: Add LV-7792 to the German ones `label_failure · GLS · timeout` (sits in a cluster of 2 with T-085)
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 2.67 [carrier=GLS, symptom=label_failure]
  - vs C22 (T-025[G-gls-it-events]): score 1.98 [carrier=GLS]
  - vs C20 (T-023[G-gls-de-labels]): score 1.97 [carrier=GLS]
- **T-030** [G-gls-de-labels] 12-02T12:45 Fenoufle: Commande bloquée FB-4851 `label_failure · GLS` (alone)
  - vs C25 (T-028[G-gls-de-labels] T-085[one-off]): score 2.98 [carrier=GLS, symptom=label_failure]
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 2.65 [carrier=GLS, symptom=label_failure]
  - vs C26 (T-029[one-off]): score 1.99 [carrier=GLS]
- **T-032** [G-gls-de-labels] 12-02T14:19 Pli Sélive: ça mouline PS-2314 `other · GLS` (sits in a cluster of 3 with T-041, T-044)
  - vs C27 (T-030[G-gls-de-labels]): score 1.98 [carrier=GLS]
  - vs C26 (T-029[one-off]): score 1.97 [carrier=GLS]
  - vs C25 (T-028[G-gls-de-labels] T-085[one-off]): score 1.96 [carrier=GLS]
- **T-034** [G-gls-de-labels] 12-02T17:06 Bocalume: TR: BC-9162 pas parti `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.88 (sits in a cluster of 2 with T-021)
  - vs C18 (T-021[G-gls-de-labels] T-034[G-gls-de-labels]): score 5.88 [carrier=GLS, follow-up from same requester or org]
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 5.86 [carrier=GLS, follow-up from same requester or org]
  - vs C9 (T-009[one-off]): score 3.58 [follow-up from same requester or org] VETO cluster is a one-off (billing_question); cluster is one person's problem (all members individual)
- **T-035** [G-gls-de-labels] 12-03T06:18 Nubrelia: NB-3226 error al sacar etiqueta `label_failure · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.49 (sits in a cluster of 3 with T-015, T-047)
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 5.49 [carrier=GLS, follow-up from same requester or org]
  - vs C24 (T-027[G-shopify-orders]): score 3.73 [follow-up from same requester or org]
  - vs C21 (T-024[one-off]): score 3.71 [follow-up from same requester or org]
- **T-039** [G-gls-de-labels] 12-03T08:21 Loom Vetchlet: LV-7821 on GLS Germany won't ship `other · GLS · DE` (alone)
  - vs C20 (T-023[G-gls-de-labels]): score 2.68 [carrier=GLS, carrier_country=DE]
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 2.65 [carrier=GLS, carrier_country=DE]
  - vs C3 (T-003[G-gls-de-labels]): score 2.33 [carrier=GLS, carrier_country=DE]
- **T-042** [G-gls-de-labels] 12-03T09:57 Fenoufle: FB-4923 also waiting `other` (alone)
  - vs C12 (T-013[G-gls-de-labels]): score 2.4 [same order ref as T-013]
  - vs C29 (T-032[G-gls-de-labels] T-041[G-gls-it-events] T-044[G-gls-de-labels]): score -0.01 []
  - vs C35 (T-040[one-off]): score -0.02 []
- **T-044** [G-gls-de-labels] 12-03T11:09 Pli Sélive: RE PS-2314 / il attend toujours `other · followup` — why: shared: follow-up from same requester or org, same order ref as T-032; score 6.97 (sits in a cluster of 3 with T-032, T-041)
  - vs C29 (T-032[G-gls-de-labels] T-041[G-gls-it-events] T-044[G-gls-de-labels]): score 6.97 [follow-up from same requester or org, same order ref as T-032]
  - vs C26 (T-029[one-off]): score 3.68 [follow-up from same requester or org]
  - vs C19 (T-022[G-shopify-orders]): score 3.63 [follow-up from same requester or org]
- **T-048** [G-gls-de-labels] 12-03T14:10 Bocalume: BC-9204 German orders blocked `order_blocked · GLS` (alone)
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 1.99 [carrier=GLS]
  - vs C39 (T-046[one-off]): score 1.97 [carrier=GLS] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
  - vs C29 (T-032[G-gls-de-labels] T-041[G-gls-it-events] T-044[G-gls-de-labels]): score 1.96 [carrier=GLS]
- **T-050** [G-gls-de-labels] 12-03T17:01 Virepot: Avant fermeture VP-6129 `other · GLS` (sits in a cluster of 2 with T-064)
  - vs C40 (T-048[G-gls-de-labels]): score 1.96 [carrier=GLS]
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 1.95 [carrier=GLS]
  - vs C39 (T-046[one-off]): score 1.93 [carrier=GLS] VETO cluster is a one-off (address_issue); cluster is one person's problem (all members individual)
- **T-052** [G-gls-de-labels] 12-04T07:16 Fenoufle: FB-4963 `label_failure · GLS · DE` (alone)
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 2.76 [carrier=GLS, symptom=label_failure]
  - vs C34 (T-039[G-gls-de-labels]): score 2.68 [carrier=GLS, carrier_country=DE]
  - vs C27 (T-030[G-gls-de-labels]): score 2.41 [carrier=GLS, symptom=label_failure]
- **T-058** [G-gls-de-labels] 12-04T09:46 Pli Sélive: PS-2370 GLS DE dernier bac `other · GLS · http_5xx` (alone)
  - vs C25 (T-028[G-gls-de-labels] T-085[one-off]): score 4.36 [error_signature=unavailable, carrier=GLS]
  - vs C48 (T-056[G-gls-it-events] T-068[G-gls-it-events]): score 1.99 [carrier=GLS]
  - vs C44 (T-052[G-gls-de-labels]): score 1.97 [carrier=GLS]

### G-shopify-orders: main cluster holds 2 (T-006, T-018)
- **T-002** [G-shopify-orders] 12-01T07:51 Loom Vetchlet: Where's web 7743? `other · shopify` (alone)
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score 0 []
- **T-011** [G-shopify-orders] 12-01T12:36 Loom Vetchlet: Fwd: another sale after 7743 `other · shopify · followup` — note: ambiguous follow-up: the org has 2 open threads (C2, C8) and nothing but the org ties this ticket to C8 (alone)
  - vs C2 (T-002[G-shopify-orders]): score 4.93 [system=shopify, follow-up from same requester or org]
  - vs C8 (T-008[G-gls-de-labels]): score 3.97 [follow-up from same requester or org]
  - vs C1 (T-001[G-gls-de-labels] T-010[G-gls-de-labels]): score -0.02 []
- **T-022** [G-shopify-orders] 12-02T08:48 Pli Sélive: Shop orders missing from morning wave `other · shopify` (alone)
  - vs C6 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 0.98 [system=shopify]
  - vs C10 (T-011[G-shopify-orders]): score 0.72 [system=shopify]
  - vs C2 (T-002[G-shopify-orders]): score 0.65 [system=shopify]
- **T-027** [G-shopify-orders] 12-02T10:41 Nubrelia: No entra NB-3174 de la tienda `other · shopify` (alone)
  - vs C19 (T-022[G-shopify-orders]): score 0.97 [system=shopify]
  - vs C6 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 0.95 [system=shopify]
  - vs C10 (T-011[G-shopify-orders]): score 0.69 [system=shopify]
- **T-031** [G-shopify-orders] 12-02T13:29 Loom Vetchlet: LV-7776 missed as well `other · shopify` (alone)
  - vs C24 (T-027[G-shopify-orders]): score 0.96 [system=shopify]
  - vs C19 (T-022[G-shopify-orders]): score 0.93 [system=shopify]
  - vs C6 (T-006[G-shopify-orders] T-018[G-shopify-orders]): score 0.92 [system=shopify]

### G-gls-it-events: main cluster holds 3 (T-005, T-017, T-059, T-078)
- **T-025** [G-gls-it-events] 12-02T09:56 Loom Vetchlet: Three Italian buyers asking where it is `other · GLS` (alone)
  - vs C20 (T-023[G-gls-de-labels]): score 1.99 [carrier=GLS]
  - vs C18 (T-021[G-gls-de-labels] T-034[G-gls-de-labels]): score 1.98 [carrier=GLS]
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 1.96 [carrier=GLS]
- **T-036** [G-gls-it-events] 12-03T06:54 Virepot: VP-5912 jamais parti d'après le lien `tracking_not_updating · GLS · IT` (sits in a cluster of 2 with T-081)
  - vs C8 (T-008[G-gls-de-labels]): score 2.38 [carrier=GLS, symptom=tracking_not_updating]
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 1.99 [carrier=GLS] VETO symptom families disjoint (tracking_not_updating vs label_failure)
  - vs C18 (T-021[G-gls-de-labels] T-034[G-gls-de-labels]): score 1.81 [carrier=GLS]
- **T-041** [G-gls-it-events] 12-03T09:19 Pli Sélive: Cliente à Turin / PS-2150 `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.74 (sits in a cluster of 3 with T-032, T-044)
  - vs C29 (T-032[G-gls-de-labels] T-041[G-gls-it-events] T-044[G-gls-de-labels]): score 5.74 [carrier=GLS, follow-up from same requester or org]
  - vs C26 (T-029[one-off]): score 5.71 [carrier=GLS, follow-up from same requester or org]
  - vs C3 (T-003[G-gls-de-labels]): score 5.32 [carrier=GLS, follow-up from same requester or org]
- **T-047** [G-gls-it-events] 12-03T13:43 Nubrelia: NB-3017 sigue como preparado `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.9 (sits in a cluster of 3 with T-015, T-035)
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 5.9 [carrier=GLS, follow-up from same requester or org]
  - vs C24 (T-027[G-shopify-orders]): score 3.62 [follow-up from same requester or org]
  - vs C21 (T-024[one-off]): score 3.61 [follow-up from same requester or org]
- **T-051** [G-gls-it-events] 12-04T06:57 Loom Vetchlet: Re LV-7612 tracking `tracking_not_updating` (alone)
  - vs C22 (T-025[G-gls-it-events]): score 2.37 [same order ref as T-025]
  - vs C31 (T-036[G-gls-it-events] T-081[G-gls-it-events]): score 0.67 [symptom=tracking_not_updating]
  - vs C8 (T-008[G-gls-de-labels]): score 0.04 [symptom=tracking_not_updating]
- **T-056** [G-gls-it-events] 12-04T08:55 Fenoufle: FB-4751 suivi figé côté boutique `tracking_not_updating · GLS · IT` (sits in a cluster of 2 with T-068)
  - vs C31 (T-036[G-gls-it-events] T-081[G-gls-it-events]): score 3.64 [carrier=GLS, symptom=tracking_not_updating, carrier_country=IT]
  - vs C8 (T-008[G-gls-de-labels]): score 2.02 [carrier=GLS, symptom=tracking_not_updating]
  - vs C44 (T-052[G-gls-de-labels]): score 1.98 [carrier=GLS] VETO countries differ (IT vs DE); symptom families disjoint (tracking_not_updating vs label_failure)
- **T-064** [G-gls-it-events] 12-04T14:56 Virepot: TR VP-5931 GLS Milan `other · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.7 (sits in a cluster of 2 with T-050)
  - vs C42 (T-050[G-gls-de-labels] T-064[G-gls-it-events]): score 5.7 [carrier=GLS, follow-up from same requester or org]
  - vs C31 (T-036[G-gls-it-events] T-081[G-gls-it-events]): score 5.56 [carrier=GLS, follow-up from same requester or org]
  - vs C11 (T-012[G-gls-de-labels]): score 5 [carrier=GLS, follow-up from same requester or org]
- **T-068** [G-gls-it-events] 12-05T08:16 Fenoufle: FB-4751 buyer has collected now `other · GLS · IT · followup` — why: shared: carrier=GLS, carrier_country=IT, follow-up from same requester or org, same order ref as T-056; score 9.68 (sits in a cluster of 2 with T-056)
  - vs C48 (T-056[G-gls-it-events] T-068[G-gls-it-events]): score 9.68 [carrier=GLS, carrier_country=IT, follow-up from same requester or org, same order ref as T-056]
  - vs C44 (T-052[G-gls-de-labels]): score 5.65 [carrier=GLS, follow-up from same requester or org] VETO countries differ (IT vs DE)
  - vs C27 (T-030[G-gls-de-labels]): score 5.06 [carrier=GLS, follow-up from same requester or org]
- **T-073** [G-gls-it-events] 12-05T10:36 Pli Sélive: Italian GLS events missing PS-2147 `other · GLS` (sits in a cluster of 2 with T-086)
  - vs C48 (T-056[G-gls-it-events] T-068[G-gls-it-events]): score 1.97 [carrier=GLS]
  - vs C42 (T-050[G-gls-de-labels] T-064[G-gls-it-events]): score 1.73 [carrier=GLS]
  - vs C5 (T-005[G-gls-de-labels] T-017[G-gls-it-events] T-059[G-gls-it-events] +1): score 1.66 [carrier=GLS]
- **T-081** [G-gls-it-events] 12-06T07:11 Virepot: VP-5912, re `tracking_not_updating · followup` — why: shared: symptom=tracking_not_updating, follow-up from same requester or org, same order ref as T-036; score 7 (sits in a cluster of 2 with T-036)
  - vs C31 (T-036[G-gls-it-events] T-081[G-gls-it-events]): score 7 [symptom=tracking_not_updating, follow-up from same requester or org, same order ref as T-036]
  - vs C61 (T-074[one-off]): score 3.72 [follow-up from same requester or org]
  - vs C42 (T-050[G-gls-de-labels] T-064[G-gls-it-events]): score 3.44 [follow-up from same requester or org]
- **T-086** [G-gls-it-events] 12-06T10:13 Pli Sélive: PS-2162 reçu à Modène `tracking_not_updating · GLS · followup` — why: shared: carrier=GLS, follow-up from same requester or org; score 5.67 (sits in a cluster of 2 with T-073)
  - vs C60 (T-073[G-gls-it-events] T-086[G-gls-it-events]): score 5.67 [carrier=GLS, follow-up from same requester or org]
  - vs C50 (T-058[G-gls-de-labels]): score 5.33 [carrier=GLS, follow-up from same requester or org]
  - vs C29 (T-032[G-gls-de-labels] T-041[G-gls-it-events] T-044[G-gls-de-labels]): score 5.01 [carrier=GLS, follow-up from same requester or org]
- **T-092** [G-gls-it-events] 12-06T14:42 Fenoufle: GLS FB-4768 marqué annoncé depuis lundi `other · GLS` (alone)
  - vs C60 (T-073[G-gls-it-events] T-086[G-gls-it-events]): score 1.94 [carrier=GLS]
  - vs C25 (T-028[G-gls-de-labels] T-085[one-off]): score 1.93 [carrier=GLS]
  - vs C31 (T-036[G-gls-it-events] T-081[G-gls-it-events]): score 1.9 [carrier=GLS]

### G-colissimo-us-ddp: main cluster holds 2 (T-038, T-090, T-105)
- **T-045** [G-colissimo-us-ddp] 12-03T11:52 Loom Vetchlet: Colissimo label error LV-7849 `label_failure · Colissimo` (sits in a cluster of 2 with T-071)
  - vs C33 (T-038[G-colissimo-us-ddp] T-090[G-colissimo-us-ddp] T-105[G-brumel-print]): score 1.94 [carrier=Colissimo]
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 0.92 [symptom=label_failure] VETO carriers differ (Colissimo vs GLS)
  - vs C27 (T-030[G-gls-de-labels]): score 0.68 [symptom=label_failure] VETO carriers differ (Colissimo vs GLS)
- **T-055** [G-colissimo-us-ddp] 12-04T08:26 Nubrelia: NB-3250 no imprime Colissimo `printing_failure · Colissimo` (alone)
  - vs C38 (T-045[G-colissimo-us-ddp] T-071[G-colissimo-us-ddp]): score 1.71 [carrier=Colissimo]
  - vs C33 (T-038[G-colissimo-us-ddp] T-090[G-colissimo-us-ddp] T-105[G-brumel-print]): score 0.66 [symptom=printing_failure]
  - vs C11 (T-012[G-gls-de-labels]): score 0.06 [symptom=printing_failure]
- **T-061** [G-colissimo-us-ddp] 12-04T11:37 Virepot: VP-6162 US `label_failure · Colissimo` (alone)
  - vs C38 (T-045[G-colissimo-us-ddp] T-071[G-colissimo-us-ddp]): score 2.67 [carrier=Colissimo, symptom=label_failure]
  - vs C47 (T-055[G-colissimo-us-ddp]): score 1.96 [carrier=Colissimo]
  - vs C33 (T-038[G-colissimo-us-ddp] T-090[G-colissimo-us-ddp] T-105[G-brumel-print]): score 1.61 [carrier=Colissimo]
- **T-066** [G-colissimo-us-ddp] 12-05T07:24 Fenoufle: FB-5002 commande bloquée `order_blocked · Colissimo · US` (alone)
  - vs C33 (T-038[G-colissimo-us-ddp] T-090[G-colissimo-us-ddp] T-105[G-brumel-print]): score 2.34 [carrier=Colissimo, carrier_country=US]
  - vs C52 (T-061[G-colissimo-us-ddp]): score 1.73 [carrier=Colissimo]
  - vs C47 (T-055[G-colissimo-us-ddp]): score 1.68 [carrier=Colissimo]
- **T-071** [G-colissimo-us-ddp] 12-05T09:39 Loom Vetchlet: LV-7849 still on hold `other · Colissimo · followup` — why: shared: carrier=Colissimo, follow-up from same requester or org, same order ref as T-045; score 8.36 (sits in a cluster of 2 with T-045)
  - vs C38 (T-045[G-colissimo-us-ddp] T-071[G-colissimo-us-ddp]): score 8.36 [carrier=Colissimo, follow-up from same requester or org, same order ref as T-045]
  - vs C45 (T-053[G-dpd-parcel-count] T-065[one-off]): score 3.76 [follow-up from same requester or org] VETO carriers differ (Colissimo vs DPD)
  - vs C49 (T-057[one-off]): score 3.66 [follow-up from same requester or org]
- **T-076** [G-colissimo-us-ddp] 12-05T12:41 Pli Sélive: PS-2418 étiquette refusée `label_failure · Colissimo` (alone)
  - vs C38 (T-045[G-colissimo-us-ddp] T-071[G-colissimo-us-ddp]): score 2.96 [carrier=Colissimo, symptom=label_failure]
  - vs C52 (T-061[G-colissimo-us-ddp]): score 2.65 [carrier=Colissimo, symptom=label_failure]
  - vs C55 (T-066[G-colissimo-us-ddp]): score 1.93 [carrier=Colissimo]
- **T-083** [G-colissimo-us-ddp] 12-06T08:23 Bocalume: Colissimo BC-9356 USA DDP `other · Colissimo · US` (alone)
  - vs C55 (T-066[G-colissimo-us-ddp]): score 2.65 [carrier=Colissimo, carrier_country=US]
  - vs C63 (T-076[G-colissimo-us-ddp]): score 1.73 [carrier=Colissimo]
  - vs C38 (T-045[G-colissimo-us-ddp] T-071[G-colissimo-us-ddp]): score 1.68 [carrier=Colissimo]

### G-dpd-parcel-count: main cluster holds 2 (T-075, T-095)
- **T-053** [G-dpd-parcel-count] 12-04T07:38 Loom Vetchlet: label error LV-7901 `label_failure · DPD` (sits in a cluster of 2 with T-065)
  - vs C44 (T-052[G-gls-de-labels]): score 0.99 [symptom=label_failure] VETO carriers differ (DPD vs GLS)
  - vs C14 (T-015[G-gls-de-labels] T-035[G-gls-de-labels] T-047[G-gls-it-events]): score 0.75 [symptom=label_failure] VETO carriers differ (DPD vs GLS)
  - vs C38 (T-045[G-colissimo-us-ddp] T-071[G-colissimo-us-ddp]): score 0.73 [symptom=label_failure] VETO carriers differ (DPD vs Colissimo)
- **T-062** [G-dpd-parcel-count] 12-04T12:21 Pli Sélive: DPD / PS-2394 / label error `label_failure · DPD · followup` — note: ambiguous follow-up: the org has 4 open threads (C41, C19, C15, C13) and nothing but the org ties this ticket to C41, C19, C15, C13 (alone)
  - vs C50 (T-058[G-gls-de-labels]): score 3.96 [follow-up from same requester or org] VETO carriers differ (DPD vs GLS)
  - vs C41 (T-049[one-off]): score 3.71 [follow-up from same requester or org]
  - vs C29 (T-032[G-gls-de-labels] T-041[G-gls-it-events] T-044[G-gls-de-labels]): score 3.65 [follow-up from same requester or org] VETO carriers differ (DPD vs GLS)
- **T-069** [G-dpd-parcel-count] 12-05T08:51 Bocalume: label error BC-9291 `label_failure · DPD` (alone)
  - vs C45 (T-053[G-dpd-parcel-count] T-065[one-off]): score 2.77 [carrier=DPD, symptom=label_failure]
  - vs C53 (T-062[G-dpd-parcel-count]): score 2.72 [carrier=DPD, symptom=label_failure]
  - vs C52 (T-061[G-colissimo-us-ddp]): score 0.71 [symptom=label_failure] VETO carriers differ (DPD vs Colissimo)
- **T-084** [G-dpd-parcel-count] 12-06T08:59 Pli Sélive: PS-2440 13 colis en plan `label_failure · DPD` (alone)
  - vs C62 (T-075[G-dpd-parcel-count] T-095[G-dpd-parcel-count]): score 2.71 [carrier=DPD, symptom=label_failure]
  - vs C57 (T-069[G-dpd-parcel-count]): score 2.66 [carrier=DPD, symptom=label_failure]
  - vs C45 (T-053[G-dpd-parcel-count] T-065[one-off]): score 2.44 [carrier=DPD, symptom=label_failure]
- **T-088** [G-dpd-parcel-count] 12-06T11:17 Loom Vetchlet: Another DPD replen stuck LV-8039 `printing_failure · DPD` (alone)
  - vs C69 (T-084[G-dpd-parcel-count]): score 1.97 [carrier=DPD]
  - vs C62 (T-075[G-dpd-parcel-count] T-095[G-dpd-parcel-count]): score 1.67 [carrier=DPD]
  - vs C57 (T-069[G-dpd-parcel-count]): score 1.63 [carrier=DPD]
- **T-102** [G-dpd-parcel-count] 12-07T10:48 Pli Sélive: DPD PS-2482 label error `printing_failure · DPD` (alone)
  - vs C62 (T-075[G-dpd-parcel-count] T-095[G-dpd-parcel-count]): score 1.94 [carrier=DPD]
  - vs C69 (T-084[G-dpd-parcel-count]): score 1.64 [carrier=DPD]
  - vs C57 (T-069[G-dpd-parcel-count]): score 1.31 [carrier=DPD]

### G-brumel-print: main cluster holds 2 (T-097, T-109)
- **T-100** [G-brumel-print] 12-07T09:21 Bocalume: Le poste C du débord ne crache plus rien `printing_failure · DPD` (alone)
  - vs C62 (T-075[G-dpd-parcel-count] T-095[G-dpd-parcel-count]): score 1.96 [carrier=DPD]
  - vs C69 (T-084[G-dpd-parcel-count]): score 1.66 [carrier=DPD]
  - vs C57 (T-069[G-dpd-parcel-count]): score 1.33 [carrier=DPD]
- **T-105** [G-brumel-print] 12-07T13:05 Fenoufle: Brumel benches B and D queue just climbs `label_failure · Colissimo · followup` — why: shared: carrier=Colissimo, follow-up from same requester or org; score 5.66 (sits in a cluster of 3 with T-038, T-090)
  - vs C33 (T-038[G-colissimo-us-ddp] T-090[G-colissimo-us-ddp] T-105[G-brumel-print]): score 5.66 [carrier=Colissimo, follow-up from same requester or org]
  - vs C55 (T-066[G-colissimo-us-ddp]): score 5.25 [carrier=Colissimo, follow-up from same requester or org]
  - vs C44 (T-052[G-gls-de-labels]): score 4 [symptom=label_failure, follow-up from same requester or org] VETO carriers differ (Colissimo vs GLS)
- **T-114** [G-brumel-print] 12-08T09:06 Virepot: VP-6328 impression bloquée au quai annexe `order_blocked · disk_full` (alone)
  - vs C92 (T-113[one-off]): score -0.01 []
  - vs C91 (T-112[one-off]): score -0.01 [] VETO cluster is a one-off (billing_question); cluster is one person's problem (all members individual)
  - vs C90 (T-111[G-dispatch-mail]): score -0.02 []

### G-dispatch-mail: main cluster holds 1 (T-111)
- **T-116** [G-dispatch-mail] 12-08T10:23 Virepot: Personne n'a eu le mail de départ ? `tracking_not_updating` (alone)
  - vs C78 (T-097[G-brumel-print] T-109[G-brumel-print]): score 0.95 [symptom=tracking_not_updating]
  - vs C60 (T-073[G-gls-it-events] T-086[G-gls-it-events]): score 0.33 [symptom=tracking_not_updating]
  - vs C31 (T-036[G-gls-it-events] T-081[G-gls-it-events]): score 0.29 [symptom=tracking_not_updating]
- **T-119** [G-dispatch-mail] 12-08T13:49 Bocalume: BC-9482 / shipped but no heads-up `other` (alone)
  - vs C97 (T-118[one-off]): score -0.02 []
  - vs C96 (T-117[one-off]): score -0.04 []
  - vs C95 (T-116[G-dispatch-mail]): score -0.05 []
- **T-123** [G-dispatch-mail] 12-09T06:41 Fenoufle: FB-5210 mail expédié absent `billing_question · individual` (alone)
  - vs C91 (T-112[one-off]): score -2.31 [symptom=billing_question, individual cause likely] VETO one-off symptom (billing_question); cluster is one person's problem (all members individual)
  - vs C101 (T-122[one-off]): score -3.19 [individual cause likely] VETO one-off symptom (billing_question)
  - vs C100 (T-121[one-off]): score -3.21 [individual cause likely] VETO one-off symptom (billing_question)
- **T-129** [G-dispatch-mail] 12-09T10:17 Virepot: Re VP-6321 pas de mail `address_issue · followup · individual` — note: ambiguous follow-up: the org has 6 open threads (C95, C82, C31, C61, C52, C37) and nothing but the org ties this ticket to C82, C31, C61, C52, C37 (alone)
  - vs C95 (T-116[G-dispatch-mail]): score 3.67 [follow-up from same requester or org, same order ref as T-116, individual cause likely]
  - vs C93 (T-114[G-brumel-print]): score 0.65 [follow-up from same requester or org, individual cause likely] VETO one-off symptom (address_issue)
  - vs C82 (T-101[one-off]): score 0.33 [follow-up from same requester or org, individual cause likely]

### G-shopify-stock: main cluster holds 1 (T-124)
- **T-127** [G-shopify-stock] 12-09T09:03 Nubrelia: Stock viejo en la tienda NB-LINO `stock_mismatch · shopify · followup` — note: ambiguous follow-up: the org has 5 open threads (C24, C87, C70, C56, C21) and nothing but the org ties this ticket to C87, C70, C56, C21 (alone)
  - vs C24 (T-027[G-shopify-orders]): score 4 [system=shopify, follow-up from same requester or org]
  - vs C94 (T-115[one-off]): score 3.68 [follow-up from same requester or org] VETO symptom families disjoint (stock_mismatch vs order_blocked)
  - vs C87 (T-107[one-off]): score 3.43 [follow-up from same requester or org]
- **T-132** [G-shopify-stock] 12-09T13:08 Bocalume: BC-COQ / 24 sur la boutique, 4 dispo ici `other · shopify` (alone)
  - vs C106 (T-127[G-shopify-stock]): score 0.94 [system=shopify]
  - vs C103 (T-124[G-shopify-stock]): score 0.92 [system=shopify]
  - vs C110 (T-131[one-off]): score -0.02 []
- **T-136** [G-shopify-stock] 12-10T06:32 Pli Sélive: Re PS-MOU-8 maintenant deux ventes en trop `other · shopify · followup` — note: ambiguous follow-up: the org has 15 open threads (C103, C109, C99, C89, C86, C83, C77, C60, C69, C63, C58, C53, C50, C41, C29) and nothing but the org ties this ticket to C109, C99, C89, C86, C83, C77, C60, C69, C63, C58, C53, C50, C41, C29 (alone)
  - vs C103 (T-124[G-shopify-stock]): score 4.68 [system=shopify, follow-up from same requester or org]
  - vs C109 (T-130[one-off]): score 3.73 [follow-up from same requester or org]
  - vs C99 (T-120[one-off]): score 3.44 [follow-up from same requester or org]
- **T-142** [G-shopify-stock] 12-10T09:38 Bocalume: Online quantities still yesterday's problem `other · shopify · followup` — note: ambiguous follow-up: the org has 11 open threads (C111, C105, C98, C81, C76, C68, C5, C59, C57, C46, C40) and nothing but the org ties this ticket to C105, C98, C81, C76, C68, C5, C59, C57, C46, C40 (alone)
  - vs C111 (T-132[G-shopify-stock]): score 4.72 [system=shopify, follow-up from same requester or org]
  - vs C105 (T-126[one-off]): score 3.65 [follow-up from same requester or org]
  - vs C98 (T-119[G-dispatch-mail]): score 3.39 [follow-up from same requester or org]

### G-prestashop-payment: main cluster holds 1 (T-137)
- **T-140** [G-prestashop-payment] 12-10T08:33 Virepot: VP-P6417 commande bloquée `order_blocked · prestashop` (alone)
  - vs C116 (T-137[G-prestashop-payment]): score 1.98 [symptom=order_blocked, system=prestashop]
  - vs C97 (T-118[one-off]): score 0.38 [symptom=order_blocked]
  - vs C94 (T-115[one-off]): score 0.35 [symptom=order_blocked]
- **T-145** [G-prestashop-payment] 12-10T11:41 Loom Vetchlet: FW: LV-P8239 money taken, pick disabled `address_issue · prestashop · followup · individual` — note: ambiguous follow-up: the org has 6 open threads (C112, C101, C88, C71, C64, C43) and nothing but the org ties this ticket to C112, C101, C88, C71, C64, C43 (alone)
  - vs C116 (T-137[G-prestashop-payment]): score 1.94 [system=prestashop, follow-up from same requester or org, individual cause likely] VETO one-off symptom (address_issue)
  - vs C118 (T-139[one-off]): score 0.95 [follow-up from same requester or org, individual cause likely] VETO one-off symptom (address_issue)
  - vs C112 (T-133[one-off]): score 0.7 [follow-up from same requester or org, individual cause likely]
