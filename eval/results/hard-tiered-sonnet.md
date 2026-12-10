# hard-tiered-sonnet

Method: tiered. JOIN 5, ASK 1.5. LLM cost this run: $1.0042 fresh, $1.0042 including cached (269 fresh calls, 0 cached; failed calls cost $0.0000).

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

14 passes, 210806 input and 11140 output tokens in total; CLI cost $0.8531 (CLI list prices, not Forge).

| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 12-02T00:00 | 12 | 12 | 4325 | 374 | 0.0138 | 1 | 1 | 0 |
| 2 | 12-03T00:00 | 24 | 20 | 6160 | 824 | 0.0256 | 2 | 2 | 0 |
| 3 | 12-04T00:00 | 38 | 27 | 8181 | 428 | 0.0298 | 0 | 0 | 0 |
| 4 | 12-05T00:00 | 59 | 35 | 11499 | 841 | 0.0472 | 2 | 2 | 0 |
| 5 | 12-06T00:00 | 80 | 39 | 14548 | 1078 | 0.0617 | 3 | 3 | 0 |
| 6 | 12-07T00:00 | 94 | 48 | 16576 | 897 | 0.0680 | 2 | 2 | 0 |
| 7 | 12-08T00:00 | 108 | 57 | 18694 | 1077 | 0.0783 | 3 | 3 | 0 |
| 8 | 12-09T00:00 | 110 | 56 | 19525 | 1134 | 0.0822 | 2 | 2 | 0 |
| 9 | 12-10T00:00 | 112 | 57 | 20107 | 1168 | 0.0849 | 3 | 3 | 0 |
| 10 | 12-11T00:00 | 110 | 53 | 20016 | 737 | 0.0802 | 0 | 0 | 0 |
| 11 | 12-12T00:00 | 101 | 55 | 18920 | 811 | 0.0765 | 1 | 1 | 0 |
| 12 | 12-13T00:00 | 92 | 58 | 17826 | 510 | 0.0692 | 0 | 0 | 0 |
| 13 | 12-14T00:00 | 90 | 62 | 17409 | 382 | 0.0662 | 0 | 0 | 0 |
| 14 | 12-14T16:14 | 89 | 65 | 17020 | 879 | 0.0696 | 3 | 3 | 0 |

Projection at Forge prices, a pass every 24h over a full 7-day window: input ≈ 2330 + 159.2 × tickets, output ≈ 440 + 4.45 × tickets.

| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |
|---|---|---|---|---|---|---|
| 7 | 49 | 1.00 | 10132 | 658 | 0.027 | 0.027 |
| 50 | 350 | 1.00 | 58064 | 1998 | 0.136 | 0.136 |
| 200 | 1400 | 1.00 | 225268 | 6670 | 0.517 | 0.517 |

## Every proposal

- pass 1 **applied** merge C6 + C11: Same Kettle Arc order import stall: web orders stop at the retired counter-pickup order, so later paid orders miss the pick list and reserve no stock. (evidence T-006[G-linen], T-011[G-linen])
- pass 2 **applied** merge C9 + C18: Same stale Mondial Relay pickup point list: two sites can still select lockers that have already been removed. (evidence T-009[G-reed], T-020[G-reed])
- pass 2 **applied** move T-013[G-linen] -> C6: Same order import blockage: after a pickup at a retired counter, paid shop orders stop reaching the WMS. (evidence T-013[G-linen], T-006[G-linen], T-011[G-linen])
- pass 4 **applied** move T-042[G-brass] -> C1: 34 kg press to Germany rejected instantly, like the other overweight GLS parcels (32 kg and up), not the slow label timeout; the small parcels are reported separately in T-049. (evidence T-042[G-brass], T-001[G-brass], T-015[G-brass], T-031[G-brass], T-049[G-mica])
- pass 4 **applied** move T-053[G-mica] -> C31: Follow-up from the same requester: DE-Q402 has the same problem as their first email about DE-Q401, where GLS Germany labels hang and never print. (evidence T-053[G-mica], T-039[G-mica])
- pass 5 **applied** move T-068[G-mica], T-075[G-mica], T-080[G-mica] -> C31: These are follow-ups on German GLS orders still waiting for labels (DE order numbers, German cage), not the shop order import failure. (evidence T-068[G-mica], T-045[G-mica], T-075[G-mica], T-057[G-mica], T-064[G-mica], T-080[G-mica], T-059[G-mica])
- pass 5 **applied** move T-065[G-brass] -> C1: GLS Germany instantly rejects a 31.7 kg parcel, which matches the heavy-parcel refusals, not the slow timeouts on small parcels. (evidence T-065[G-brass], T-066[G-mica], T-001[G-brass], T-031[G-brass], T-042[G-brass])
- pass 5 **applied** split T-061[G-umber]: The sender customs number now prints; this label is blocked by a missing tariff code on one item, a product data fix for this customer only. (evidence T-061[G-umber], T-040[G-sable], T-063[G-sable]) WARN T-061 was joined on hard evidence: shared: carrier=Colissimo, symptom=label_failure, system=tms, carrier_country=US, follow-up from same requester or org; score 5.68
- pass 6 **applied** merge C9 + C47: Same fault: checkout still offers Mondial Relay lockers or pickup points that the carrier has already removed. (evidence T-009[G-reed], T-020[G-reed], T-088[G-reed])
- pass 6 **applied** merge C44 + C45: Same Colissimo US DDP problem: an item inside a kit has no customs tariff code, even though the sender customs number prints (not the missing sender number issue). (evidence T-061[G-umber], T-084[G-umber])
- pass 7 **applied** move T-101[G-flint] -> C4: Same GLS Italy tracking fault: the final depot relabels the parcel with a new ID, so our tracking stays in transit after delivery. (evidence T-101[G-flint], T-017[G-flint], T-029[G-flint], T-004[G-flint])
- pass 7 **applied** move T-103[G-reed] -> C9: Same problem: checkout still offers a Mondial Relay locker that the carrier has removed. (evidence T-103[G-reed], T-009[G-reed], T-020[G-reed], T-088[G-reed])
- pass 7 **applied** move T-099[G-umber] -> C44: Same Colissimo US DDP fault: an item inside a kit loses its customs tariff code, while the sender details are complete. (evidence T-099[G-umber], T-061[G-umber], T-084[G-umber])
- pass 8 **applied** move T-111[G-brass] -> C1: Overweight parcel to Germany (31 kg plus 1.1 kg packaging) refused instantly by GLS while the small one shipped: this is the heavy-parcel limit, not the small-parcel label timeouts. (evidence T-111[G-brass], T-082[G-brass], T-031[G-brass], T-041[G-mica])
- pass 8 **applied** merge C62 + C68: Same fault: when a box is added after the first one is closed, the parent order stays in packing even though all boxes have shipped, so it misses the departure sheet and dispatch email. (evidence T-107[G-clay], T-117[G-clay])
- pass 9 **applied** merge C62 + C79: Same fault: adding a carton after the first one is closed leaves the parent order open (still to pack, no dispatch email, stock still reserved) although the boxes have left. (evidence T-107[G-clay], T-117[G-clay], T-134[G-clay])
- pass 9 **applied** merge C64 + C80: Same Traverse Ocre print relay with a full disk: the test page cannot be saved while documents still open on screen. (evidence T-110[G-slate], T-119[G-slate], T-131[G-slate], T-135[G-slate])
- pass 9 **applied** move T-123[G-slate] -> C64: Follow-up from the same customer at Traverse Ocre, still waiting on the same page as the day before, when they reported the print relay test page stuck pending. (evidence T-123[G-slate], T-110[G-slate])
- pass 11 **applied** move T-151[G-clay] -> C62: Same fault with reopened multi-box orders: a box was added after the first was closed, the parent order stays in packing and the buyer gets no dispatch email. (evidence T-151[G-clay], T-117[G-clay], T-107[G-clay], T-145[G-clay])
- pass 14 **applied** move T-187[G-clay] -> C62: Same fault with reopened multi-box orders: both cartons delivered, but the parent order stays in packing and stock stays reserved. (evidence T-187[G-clay], T-134[G-clay], T-145[G-clay], T-117[G-clay])
- pass 14 **applied** move T-185[G-tin] -> C95: Same nightly wave gap: an order available at 23:59 was picked up by neither the evening wave nor the midnight one. (evidence T-185[G-tin], T-159[G-tin], T-169[G-tin])
- pass 14 **applied** merge C111 + C121: Same portal fault: attachments in support replies with a '+' in the file name can't be opened because the portal turns it into a space. (evidence T-179[G-zinc], T-189[G-zinc]) WARN errors differ (attachment_link_broken vs attachment_file_missing)
