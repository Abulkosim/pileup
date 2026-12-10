# dev-tiered-haiku-on-baseline

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.0426 fresh, $0.0426 including cached (10 fresh calls, 0 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 150 |
| B-cubed P / R / F1 | 96.1 / 100.0 / **98.0** |
| pairwise P / R | 93.7 / 100.0 |
| groups recovered | 7 / 9 |
| false merges (clusters) | 1 (cross-group 1, severe 1) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 0 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 1 | **NO** |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 1 | **NO** |
| B-cubed F1 (normal) | >= 95% | 98.0 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 100.0 over 79 tickets. Fast piles: 100.0 over 3 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-gls-de-labels | 25 | 74 | slow | 100.0 | 100.0 | yes |
| G-shopify-orders | 7 | 30 | slow | 100.0 | 100.0 | no |
| G-gls-it-events | 15 | 104 | slow | 100.0 | 100.0 | yes |
| G-colissimo-us-ddp | 9 | 77 | slow | 100.0 | 100.0 | yes |
| G-dpd-parcel-count | 8 | 75 | slow | 100.0 | 100.0 | yes |
| G-brumel-print | 5 | 25 | slow | 100.0 | 100.0 | yes |
| G-dispatch-mail | 5 | 26 | slow | 100.0 | 100.0 | yes |
| G-shopify-stock | 5 | 26 | slow | 100.0 | 100.0 | no |
| G-prestashop-payment | 3 | 5 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-gls-de-labels (25; split 25): The GLS Germany label endpoint returned 503, leaving affected parcels without a label or tracking number.
- **not recovered** G-shopify-orders (7; split 7): A stalled cursor on a shared Shopify order import worker prevented it from fetching later orders.
- recovered G-gls-it-events (15; split 15): The WMS consumer for the GLS Italy event feed stopped importing scans, leaving customer tracking pages at pre-advice.
- recovered G-colissimo-us-ddp (9; split 9): Colissimo began requiring the sender EORI on US DDP requests, which the shared customs template omitted.
- recovered G-dpd-parcel-count (8; split 8): DPD enforced a maximum of ten labels per consignment and rejected larger parcel lists.
- recovered G-brumel-print (5; split 5): The Quai Brumel print server ran out of disk space and could no longer spool jobs.
- recovered G-dispatch-mail (5; split 5): The shipping confirmation email worker stopped processing its queue, including resend requests.
- **not recovered** G-shopify-stock (5; split 5): The scheduled outbound inventory job failed before publishing updated WMS availability to Shopify.
- recovered G-prestashop-payment (3; split 3): A PrestaShop status mapping change made the WMS import paid orders as awaiting payment, blocking wave release.

## False merges (1)

### Cluster of 12: G-shopify-orders×7, G-shopify-stock×5
- **T-002** [G-shopify-orders] 12-01T07:51 Loom Vetchlet: Where's web 7743? `other · shopify`
- **T-006** [G-shopify-orders] 12-01T09:10 Virepot: TR: commande boutique VP-6011 `stock_mismatch · followup`
- **T-011** [G-shopify-orders] 12-01T12:36 Loom Vetchlet: Fwd: another sale after 7743 `other · shopify · followup` — note: ambiguous follow-up: the org has 2 open threads (C2, C8) and nothing but the org ties this ticket to C8
- **T-018** [G-shopify-orders] 12-02T07:22 Virepot: VP-6011 toujours pas en prépa `other · shopify · followup` — why: shared: follow-up from same requester or org, same order ref as T-006; score 6.69
- **T-022** [G-shopify-orders] 12-02T08:48 Pli Sélive: Shop orders missing from morning wave `other · shopify`
- **T-027** [G-shopify-orders] 12-02T10:41 Nubrelia: No entra NB-3174 de la tienda `other · shopify`
- **T-031** [G-shopify-orders] 12-02T13:29 Loom Vetchlet: LV-7776 missed as well `other · shopify`
- **T-124** [G-shopify-stock] 12-09T07:18 Pli Sélive: Shopify vend encore la tasse mousse `other · shopify`
- **T-127** [G-shopify-stock] 12-09T09:03 Nubrelia: Stock viejo en la tienda NB-LINO `stock_mismatch · shopify · followup` — why: shared: symptom=stock_mismatch, system=shopify, follow-up from same requester or org; score 5
- **T-132** [G-shopify-stock] 12-09T13:08 Bocalume: BC-COQ / 24 sur la boutique, 4 dispo ici `other · shopify`
- **T-136** [G-shopify-stock] 12-10T06:32 Pli Sélive: Re PS-MOU-8 maintenant deux ventes en trop `other · shopify · followup` — note: ambiguous follow-up: the org has 12 open threads (C6, C113, C103, C93, C89, C43, C46, C80, C22, C60, C1, C41) and nothing but the org ties this ticket to C113, C103, C93, C89, C43, C46, C80, C22, C60, C1, C41
- **T-142** [G-shopify-stock] 12-10T09:38 Bocalume: Online quantities still yesterday's problem `other · shopify · followup` — note: ambiguous follow-up: the org has 11 open threads (C6, C106, C110, C92, C43, C46, C79, C22, C61, C1, C47) and nothing but the org ties this ticket to C106, C110, C92, C43, C46, C79, C22, C61, C1, C47

## Missed joins (0)

## Reconcile passes (claude-haiku-5-5)

10 passes, 130194 input and 39738 output tokens in total; CLI cost $0.0426 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 15 | 14 | 4652 | 2818 | 0.0022 | 2 | 2 | 0 |
| 2 | 12-03T00:00 | 34 | 23 | 7135 | 5482 | 0.0038 | 5 | 5 | 0 |
| 3 | 12-04T00:00 | 50 | 24 | 9281 | 4186 | 0.0036 | 4 | 4 | 0 |
| 4 | 12-05T00:00 | 65 | 29 | 11424 | 2933 | 0.0034 | 7 | 7 | 0 |
| 5 | 12-06T00:00 | 80 | 35 | 13481 | 2453 | 0.0036 | 3 | 3 | 0 |
| 6 | 12-07T00:00 | 94 | 41 | 15400 | 3091 | 0.0043 | 3 | 3 | 0 |
| 7 | 12-08T00:00 | 108 | 49 | 17315 | 3669 | 0.0049 | 2 | 2 | 0 |
| 8 | 12-09T00:00 | 107 | 56 | 17448 | 4476 | 0.0054 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 101 | 61 | 16954 | 5145 | 0.0056 | 4 | 4 | 0 |
| 10 | 12-10T15:58 | 101 | 67 | 17104 | 5485 | 0.0058 | 3 | 3 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2353 + 141.3 × tickets, output ≈ 3484 + 6.49 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 9276 | 3802 | 0.014 | 0.014 |
| 50 | 350 | 1.00 | 51800 | 5756 | 0.040 | 0.040 |
| 200 | 1400 | 1.00 | 200143 | 12575 | 0.132 | 0.132 |

## Every proposal

- pass 1 **applied** move T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-012[G-gls-de-labels], T-015[G-gls-de-labels], T-008[G-gls-de-labels] -> C1: Same GLS Germany label failure as FB-4812 (Essen): labels to DE destinations (Essen, Bremen, Leipzig, Kiel, Gand-excluded) fail to print or are never generated across five sites, while the same printers work for other carriers. (evidence T-001[G-gls-de-labels], T-010[G-gls-de-labels], T-003[G-gls-de-labels], T-005[G-gls-de-labels], T-012[G-gls-de-labels], T-015[G-gls-de-labels], T-008[G-gls-de-labels])
- pass 1 **applied** new_cluster T-002[G-shopify-orders], T-011[G-shopify-orders]: Loom Vetchlet Shopify orders stop at web 7740 on the Halle Ormeil warehouse screen; later paid orders (7743, 7759) do not reach the pick list. One order-sync break, not separate issues. (evidence T-002[G-shopify-orders], T-011[G-shopify-orders])
- pass 2 **applied** merge C1 + C18: Same GLS Germany label failure: labels to DE (Hamburg, Berlin) do not print at Nef Sorne, same symptom as the Essen/Bremen/Leipzig cluster. (evidence T-021[G-gls-de-labels], T-034[G-gls-de-labels], T-005[G-gls-de-labels], T-015[G-gls-de-labels])
- pass 2 **applied** move T-017[G-gls-it-events] -> C22: GLS Italy tracking: Parma parcel shows delivered at GLS but announced in the shop, same Italian GLS status problem as the Bologna pre-advice ticket. Not a German label issue. (evidence T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 2 **applied** move T-016[G-gls-de-labels], T-023[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels] -> C1: Same GLS Germany label failure: follow-up on PS-2216 (DE), 'same Germany GLS pile' at Fenoufle, follow-up on VP-5984 (Leipzig), GLS DE label timeout, Düsseldorf label missing, Ulm label not printing. (evidence T-003[G-gls-de-labels], T-016[G-gls-de-labels], T-023[G-gls-de-labels], T-012[G-gls-de-labels], T-026[G-gls-de-labels], T-028[G-gls-de-labels], T-030[G-gls-de-labels], T-032[G-gls-de-labels])
- pass 2 **applied** merge C6 + C15: Same Shopify order-import stop: web orders paid from about 07:18-07:30 on 12-01 do not reach the warehouse pick list at Virepot and Loom Vetchlet. (evidence T-002[G-shopify-orders], T-011[G-shopify-orders], T-006[G-shopify-orders], T-018[G-shopify-orders]) WARN T-002 was moved by pass 1 (new_cluster); this changes it again; T-011 was moved by pass 1 (new_cluster); this changes it again
- pass 2 **applied** move T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders] -> C6: Same Shopify order-import stop: shop orders paid after the cut-off are missing from the warehouse at Clos Tilve, Patio Nubal and Halle Ormeil. (evidence T-022[G-shopify-orders], T-027[G-shopify-orders], T-031[G-shopify-orders], T-002[G-shopify-orders])
- pass 3 **applied** move T-041[G-gls-it-events], T-047[G-gls-it-events] -> C22: These are GLS Italy tracking mismatches (Turin and Pisa): the carrier shows delivered or handed over while our tracking page still shows announced. That is the C22 cause, not the German label outage. (evidence T-041[G-gls-it-events], T-047[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 3 **applied** move T-036[G-gls-it-events] -> C22: GLS Italy tracking link stuck at step one while GLS shows Italian scans. Same cause as the GLS Italy tracking mismatch in C22. (evidence T-036[G-gls-it-events], T-017[G-gls-it-events], T-025[G-gls-it-events])
- pass 3 **applied** move T-013[G-gls-de-labels], T-039[G-gls-de-labels], T-042[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels] -> C1: Same GLS Germany label outage: labels to DE stall or come back blank at the Quai Brumel, Halle Ormeil, Nef Sorne and Virepot sites. Joins the C1 German label cluster. (evidence T-013[G-gls-de-labels], T-039[G-gls-de-labels], T-042[G-gls-de-labels], T-048[G-gls-de-labels], T-050[G-gls-de-labels], T-001[G-gls-de-labels], T-003[G-gls-de-labels])
- pass 3 **applied** new_cluster T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp]: Colissimo US label fails at the customs or duty panel (red on customs part, panel drops out); two sites, same service, separate from the GLS issues. (evidence T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-052[G-gls-de-labels] -> C1: Same GLS Germany label outage: a GLS DE departure came off the belt with no label on 12-04, the same failure seen since 12-01. (evidence T-052[G-gls-de-labels], T-001[G-gls-de-labels], T-039[G-gls-de-labels])
- pass 4 **applied** move T-058[G-gls-de-labels] -> C1: Same GLS Germany label outage: the label step returns a 503 Service Unavailable at the last bench, matching the GLS DE failures since 12-01. (evidence T-058[G-gls-de-labels], T-028[G-gls-de-labels], T-013[G-gls-de-labels])
- pass 4 **applied** move T-051[G-gls-it-events] -> C22: Same GLS Italy tracking problem on LV-7612: the parcel is signed in Bologna but the shop page still shows announced. (evidence T-051[G-gls-it-events], T-025[G-gls-it-events])
- pass 4 **applied** move T-056[G-gls-it-events] -> C22: Same GLS Italy tracking gap: GLS shows the parcel in Bari while the shop page stays at announced, as in the other Italian cases. (evidence T-056[G-gls-it-events], T-036[G-gls-it-events], T-041[G-gls-it-events])
- pass 4 **applied** move T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp] -> C43: Same Colissimo US duty-paid label failure: the customs part blocks the label and asks for a sender identifier, as on the earlier US labels. (evidence T-055[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp])
- pass 4 **applied** move T-062[G-dpd-parcel-count] -> C46: Same DPD label failure: the first page of the label does not print for multi-parcel orders while small orders still go through. (evidence T-062[G-dpd-parcel-count], T-053[G-dpd-parcel-count])
- pass 4 **applied** split T-065[one-off]: One-off: a typo in a customer phone number on LV-7890, not a DPD label failure. (evidence T-065[one-off]) WARN T-065 was joined on hard evidence: shared: carrier=DPD, follow-up from same requester or org; score 5.88
- pass 5 **applied** move T-073[G-gls-it-events] -> C22: Same GLS Italy tracking gap: the carrier shows scans in Italy but our customer tracking view stays at the first step since dispatch (PS-2147). (evidence T-073[G-gls-it-events], T-036[G-gls-it-events], T-041[G-gls-it-events])
- pass 5 **applied** move T-076[G-colissimo-us-ddp], T-066[G-colissimo-us-ddp] -> C43: Same Colissimo US duty-paid label failure: labels to the USA with duties paid by the shop are rejected at the customs or sender step (PS-2418, FB-5002). (evidence T-076[G-colissimo-us-ddp], T-066[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-045[G-colissimo-us-ddp], T-061[G-colissimo-us-ddp])
- pass 5 **applied** move T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count] -> C46: Same DPD multi-parcel label failure: a store replenishment to one address with many cartons gives no labels, while a single parcel still prints (BC-9291, NB-3301). (evidence T-069[G-dpd-parcel-count], T-075[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 6 **applied** move T-092[G-gls-it-events] -> C22: Same GLS Italy tracking problem: parcel delivered at Trieste but the customer-facing link still shows 'announced'. (evidence T-092[G-gls-it-events], T-056[G-gls-it-events], T-068[G-gls-it-events])
- pass 6 **applied** move T-083[G-colissimo-us-ddp] -> C43: Same Colissimo US duty-paid customs refusal: the DDP customs file is rejected when the real sales condition is set. (evidence T-083[G-colissimo-us-ddp], T-038[G-colissimo-us-ddp], T-066[G-colissimo-us-ddp], T-071[G-colissimo-us-ddp])
- pass 6 **applied** move T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count] -> C46: Same DPD multi-parcel label failure: a batch of 13 or 18 cartons to one address will not generate the label set, while single parcels print. (evidence T-084[G-dpd-parcel-count], T-088[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-075[G-dpd-parcel-count])
- pass 7 **applied** move T-102[G-dpd-parcel-count] -> C46: Same DPD per-consignment limit as the other DPD cases: a 10-carton consignment prints, an 11-carton one fails at Pli Sélive Clos Tilve. (evidence T-102[G-dpd-parcel-count], T-053[G-dpd-parcel-count], T-088[G-dpd-parcel-count], T-062[G-dpd-parcel-count])
- pass 7 **applied** new_cluster T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print]: Quai Brumel print queue stalled: jobs sit at 'waiting' on benches B and D and packing printer B, and poste C prints nothing. Not a carrier rule issue, so it leaves the Colissimo US cluster. (evidence T-105[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print]) WARN carriers differ (GLS vs DPD)
- pass 8 **applied** new_cluster T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail]: Same shipping-notification outage since 12-08 morning: despatch or on-its-way emails not reaching buyers or test mailboxes, while purchase receipts still arrive. Three separate shops affected. (evidence T-111[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 8 **applied** move T-114[G-brumel-print] -> C92: Same Quai Brumel print spool failure: jobs queue and nothing comes out at station A, error 'spool: no space left', matching the Brumel print queue problem at benches B, C and D. (evidence T-114[G-brumel-print], T-097[G-brumel-print], T-100[G-brumel-print], T-105[G-brumel-print])
- pass 9 **applied** move T-124[G-shopify-stock] -> C6: Same Shopify stock sync fault: WMS shows zero for PS-MOU-8 after last night's count while the shop still shows 7, as in C6 where the shop keeps old quantities. (evidence T-124[G-shopify-stock], T-127[G-shopify-stock])
- pass 9 **applied** move T-132[G-shopify-stock] -> C6: Same Shopify stock sync fault: the exit movement is dated yesterday in the WMS but the shop still shows the old value for BC-COQ, as in C6. (evidence T-132[G-shopify-stock], T-127[G-shopify-stock])
- pass 9 **applied** move T-129[G-dispatch-mail] -> C106: Follow-up on VP-6321: the shipping-notice email still never arrives to the test address, same missing despatch email as C106. (evidence T-129[G-dispatch-mail], T-116[G-dispatch-mail])
- pass 9 **applied** move T-123[G-dispatch-mail] -> C106: Missing 'order has shipped' email for FB-5210 with the parcel already out: same missing despatch email as C106, not a billing question. (evidence T-123[G-dispatch-mail], T-116[G-dispatch-mail], T-119[G-dispatch-mail])
- pass 10 **applied** move T-136[G-shopify-stock] -> C6: Same Shopify stock sync fault as C6: PS-MOU-8 is zero in the WMS but still shows 7 on the shop, so the shop keeps selling it. (evidence T-136[G-shopify-stock], T-124[G-shopify-stock])
- pass 10 **applied** move T-142[G-shopify-stock] -> C6: Same Shopify stock sync fault as C6: BC-COQ and BC-FEN are right in the WMS but the shop has not taken any adjustment since Tuesday night. (evidence T-142[G-shopify-stock], T-132[G-shopify-stock])
- pass 10 **applied** new_cluster T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment]: PrestaShop orders paid in the shop (payment accepted) show as awaiting payment in the WMS, so they cannot be put in a wave. Three orders at two sites so far. (evidence T-137[G-prestashop-payment], T-140[G-prestashop-payment], T-145[G-prestashop-payment])
