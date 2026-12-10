# hard-tiered-sonnet

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $0.8508 fresh, $1.0090 including cached (25 fresh calls, 244 cached; failed calls cost $0.0000).

| metric | value |
|---|---|
| tickets | 196 |
| B-cubed P / R / F1 | 100.0 / 100.0 / **100.0** |
| pairwise P / R | 100.0 / 100.0 |
| groups recovered | 13 / 13 |
| false merges (clusters) | 0 (cross-group 0, severe 0) |
| true one-offs placed in incidents | 0 |
| one-off purity | 100.0 |
| missed joins (tickets) | 0 |

## Bar

| check | target | value | pass |
|---|---|---|---|
| merges across two true causes (any size) | 0 | 0 | yes |
| one-offs wrongly attached | <= 2% | 0.0% | yes |
| merges between true groups of size >= 3 | 0 | 0 | yes |
| B-cubed F1 (normal) | >= 95% | 100.0 | yes |

Slow piles (first to last ticket >= 24h): B-cubed recall 100.0 over 97 tickets. Fast piles: 100.0 over 2 tickets.

| group | size | span h | pace | recall | main share | recovered |
|---|---|---|---|---|---|---|
| G-brass | 10 | 215 | slow | 100.0 | 100.0 | yes |
| G-flint | 8 | 242 | slow | 100.0 | 100.0 | yes |
| G-linen | 7 | 53 | slow | 100.0 | 100.0 | yes |
| G-reed | 4 | 142 | slow | 100.0 | 100.0 | yes |
| G-sable | 10 | 217 | slow | 100.0 | 100.0 | yes |
| G-cork | 6 | 98 | slow | 100.0 | 100.0 | yes |
| G-mica | 26 | 48 | slow | 100.0 | 100.0 | yes |
| G-umber | 9 | 193 | slow | 100.0 | 100.0 | yes |
| G-clay | 6 | 161 | slow | 100.0 | 100.0 | yes |
| G-slate | 5 | 32 | slow | 100.0 | 100.0 | yes |
| G-ash | 3 | 92 | slow | 100.0 | 100.0 | yes |
| G-tin | 3 | 64 | slow | 100.0 | 100.0 | yes |
| G-zinc | 2 | 22 | fast | 100.0 | 100.0 | yes |

## Groups

- recovered G-brass (10; split 10): GLS Germany rejects a single parcel above 31.5 kg gross when the packed weight is confirmed.
- recovered G-flint (8; split 8): The GLS Italy tracking feed fails to associate the final depot's replacement parcel number with the original shipment.
- recovered G-linen (7; split 7): A pickup order referencing a retired collection counter stalls the sales connector's per-store import cursor, preventing
- recovered G-reed (4; split 4): Checkout serves a stale Mondial Relay locker directory that still contains decommissioned locations.
- recovered G-sable (10; split 10): The replacement sender-profile mapping omits the exporter EORI from the Colissimo US DDP shipper block.
- recovered G-cork (6; split 6): The DPD service rejects a consignment above ten parcels and returns no labels for the batch.
- recovered G-mica (26; split 26): A GLS Germany label-service availability incident produces upstream 503 responses and creation timeouts.
- recovered G-umber (9; split 9): The Colissimo US DDP declaration builder drops child-item HS codes when it expands bundles into goods lines.
- recovered G-clay (6; split 6): Reopening a packed order to add a carton after first closure loses the final parent dispatch transition, leaving manifes
- recovered G-slate (5; split 5): The spool disk fills on the shared Traverse Ocre print relay, preventing local job creation.
- recovered G-ash (3; split 3): An incorrect second-page crop box in the Asendia customs PDF template cuts off the signature area.
- recovered G-tin (3; split 3): The overnight wave selector excludes the entire 23:59 local minute from consecutive daily selection windows.
- recovered G-zinc (2; split 2): Portal reply attachment links decode literal plus signs in filenames as spaces, requesting a nonexistent file.

## False merges (0)

## Missed joins (0)

## Reconcile passes (claude-sonnet-5-5)

14 passes, 210625 input and 10965 output tokens in total; CLI cost $0.8579 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 12 | 12 | 4325 | 374 | 0.0138 | 1 | 1 | 0 |
| 2 | 12-03T00:00 | 24 | 20 | 6151 | 760 | 0.0322 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 38 | 27 | 8172 | 419 | 0.0296 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 59 | 35 | 11478 | 875 | 0.0474 | 2 | 2 | 0 |
| 5 | 12-06T00:00 | 80 | 39 | 14520 | 1111 | 0.0619 | 3 | 3 | 0 |
| 6 | 12-07T00:00 | 94 | 48 | 16548 | 919 | 0.0681 | 2 | 2 | 0 |
| 7 | 12-08T00:00 | 108 | 57 | 18666 | 1068 | 0.0781 | 3 | 3 | 0 |
| 8 | 12-09T00:00 | 110 | 56 | 19497 | 947 | 0.0802 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 112 | 57 | 20091 | 1294 | 0.0861 | 3 | 3 | 0 |
| 10 | 12-11T00:00 | 110 | 53 | 20000 | 605 | 0.0788 | 0 | 0 | 0 |
| 11 | 12-12T00:00 | 101 | 55 | 18916 | 773 | 0.0761 | 1 | 1 | 0 |
| 12 | 12-13T00:00 | 92 | 58 | 17829 | 558 | 0.0696 | 0 | 0 | 0 |
| 13 | 12-14T00:00 | 90 | 62 | 17412 | 480 | 0.0672 | 0 | 0 | 0 |
| 14 | 12-14T16:14 | 89 | 65 | 17020 | 782 | 0.0686 | 3 | 3 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2326 + 159.1 × tickets, output ≈ 440 + 4.29 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 10123 | 651 | 0.027 | 0.027 |
| 50 | 350 | 1.00 | 58019 | 1941 | 0.135 | 0.135 |
| 200 | 1400 | 1.00 | 225099 | 6443 | 0.515 | 0.515 |

## Every proposal

- pass 1 **applied** merge C6 + C11: Same Kettle Arc order import stall: web orders stop at the retired counter-pickup order, so later paid orders miss the pick list and reserve no stock. (evidence T-006[G-linen], T-011[G-linen]) WARN symptom families disjoint (stock_mismatch vs order_not_imported); nothing in the requests’ fields ties them together; only the model says so
- pass 2 **applied** move T-013[G-linen] -> C6: Same order import blockage: paid web orders stop reaching the WMS right after a pickup order for a retired shop counter. (evidence T-013[G-linen], T-006[G-linen], T-011[G-linen]) WARN nothing in the requests’ fields ties them together; only the model says so
- pass 2 **applied** merge C9 + C18: Same Mondial Relay pickup point list problem: checkout still offers lockers that have been removed, at two different customers. (evidence T-009[G-reed], T-020[G-reed]) WARN T-020 look like a one-off (address_issue); nothing in the requests’ fields ties them together; only the model says so
- pass 4 **applied** move T-042[G-brass] -> C1: This is the 34 kg press refused instantly, an overweight GLS Germany parcel like the others over about 32 kg, not the 4 December timeouts on small parcels (reported separately in T-049). (evidence T-042[G-brass], T-001[G-brass], T-015[G-brass], T-031[G-brass], T-049[G-mica]) WARN nothing in the fields separates T-042 from C31; only the model says so
- pass 4 **applied** move T-053[G-mica] -> C31: Follow-up from the same customer: DE-Q402 has the same problem as their first email about DE-Q401, where GLS Germany labels hang and never print. (evidence T-053[G-mica], T-039[G-mica])
- pass 5 **applied** move T-065[G-brass] -> C1: A 31.7 kg parcel to Germany is rejected instantly: this is the GLS heavy-parcel refusal, not the slow label timeout on small parcels. (evidence T-065[G-brass], T-001[G-brass], T-015[G-brass], T-042[G-brass], T-066[G-mica]) WARN nothing in the fields separates T-065 from C31; only the model says so
- pass 5 **applied** move T-068[G-mica], T-075[G-mica], T-080[G-mica] -> C31: Follow-ups about German orders still waiting since the GLS Germany label timeouts, not the shop order import blocked by the retired pickup counter. (evidence T-068[G-mica], T-045[G-mica], T-075[G-mica], T-064[G-mica], T-080[G-mica], T-059[G-mica]) WARN nothing in the fields separates T-068 from C6; only the model says so; nothing in the fields separates T-075 from C6; only the model says so; nothing in the fields separates T-080 from C6; only the model says so
- pass 5 **applied** split T-061[G-umber]: The sender customs number now prints; this label is held by one item with no tariff code, not the missing sender customs number. (evidence T-061[G-umber], T-040[G-sable], T-063[G-sable], T-025[G-sable]) WARN T-061 was joined on hard evidence (same order or same requester); nothing in the fields separates T-061 from C22; only the model says so
- pass 6 **applied** merge C9 + C47: Same Mondial Relay fault: checkout still offers pickup lockers that have been removed, so orders can't be dropped off and need rerouting. (evidence T-009[G-reed], T-020[G-reed], T-088[G-reed]) WARN T-009, T-020 look like a one-off (address_issue); nothing in the requests’ fields ties them together; only the model says so
- pass 6 **applied** new_cluster T-061[G-umber], T-084[G-umber]: Colissimo US DDP: an item inside a kit has no customs tariff code, although the sender customs number prints. This differs from the blank sender customs number incident. (evidence T-061[G-umber], T-084[G-umber]) WARN T-061 looks like a one-off (individual cause); T-061 was moved by pass 5 (split); this changes it again
- pass 7 **applied** move T-101[G-flint] -> C4: Same GLS Italy tracking fault: the final depot relabels the parcel with a second code, so delivery never shows and the parcel stays in transfer. (evidence T-101[G-flint], T-017[G-flint], T-029[G-flint], T-004[G-flint])
- pass 7 **applied** move T-103[G-reed] -> C9: Same Mondial Relay problem: a locker the carrier has removed is still offered at checkout. (evidence T-103[G-reed], T-088[G-reed], T-020[G-reed], T-009[G-reed]) WARN the target is a one-off (address_issue); nothing in the requests’ fields ties them together; only the model says so
- pass 7 **applied** move T-099[G-umber] -> C53: Same Colissimo US DDP kit fault: sender details are complete, but an item inside the kit loses its customs tariff code. (evidence T-099[G-umber], T-061[G-umber], T-084[G-umber]) WARN T-099 looks like a one-off (individual cause)
- pass 8 **applied** move T-111[G-brass] -> C1: Heavy parcel (31 kg plus 1.1 kg packaging) refused instantly by GLS Germany at weight confirmation: this is the overweight refusal, not the small-parcel label timeout. (evidence T-111[G-brass], T-095[G-brass], T-082[G-brass], T-031[G-brass]) WARN nothing in the fields separates T-111 from C31; only the model says so
- pass 8 **applied** new_cluster T-107[G-clay], T-117[G-clay]: Same fault: a box added after the first one was closed leaves the parent order stuck in packing although all parcels are scanned, so it misses the departure sheet and no dispatch email goes out. (evidence T-107[G-clay], T-117[G-clay]) WARN symptom families disjoint (order_status_wrong vs notification_missing); nothing in the requests’ fields ties them together; only the model says so; symptom families disjoint (notification_missing vs order_status_wrong)
- pass 9 **applied** move T-135[G-slate] -> C65: Same Traverse Ocre print relay with no disk space: the test cannot be saved although slips still open on screen. (evidence T-135[G-slate], T-110[G-slate], T-119[G-slate], T-131[G-slate])
- pass 9 **applied** move T-123[G-slate] -> C65: Follow-up from the same customer at Traverse Ocre, still waiting on the same page as yesterday, when they reported the print relay test page stuck pending. (evidence T-123[G-slate], T-110[G-slate])
- pass 9 **applied** move T-134[G-clay] -> C74: Same fault when a carton is added after the first one is closed: the parent order is not updated as shipped, so the stock stays reserved although the driver has both cartons. (evidence T-134[G-clay], T-107[G-clay], T-117[G-clay]) WARN symptom families disjoint (stock_mismatch vs order_status_wrong); nothing in the requests’ fields ties them together; only the model says so
- pass 11 **applied** move T-151[G-clay] -> C74: Same fault with reopened multi-parcel orders: a box added after the first was closed leaves the order stuck in packing and the buyer gets no dispatch email. (evidence T-151[G-clay], T-117[G-clay], T-107[G-clay], T-145[G-clay]) WARN symptom families disjoint (notification_missing vs order_status_wrong)
- pass 14 **applied** move T-187[G-clay] -> C74: Same fault with reopened multi-box orders: a closed box was reopened to add another, and the order stays in packing with stock still reserved after delivery. (evidence T-187[G-clay], T-134[G-clay], T-145[G-clay], T-151[G-clay]) WARN nothing in the requests’ fields ties them together; only the model says so
- pass 14 **applied** move T-185[G-tin] -> C97: Same end-of-day wave gap: an order available at 23:59 was picked up by neither the previous wave nor the midnight one. (evidence T-185[G-tin], T-159[G-tin], T-169[G-tin]) WARN nothing in the requests’ fields ties them together; only the model says so
- pass 14 **applied** merge C113 + C123: Same portal attachment fault: a "+" in the filename of a support reply attachment turns into a space, so the portal can't find the file although the emailed copy opens. (evidence T-179[G-zinc], T-189[G-zinc]) WARN errors differ (attachment_link_broken vs attachment_file_missing); nothing in the requests’ fields ties them together; only the model says so
