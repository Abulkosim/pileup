# Pileup test set spec

Purpose: judge whether Pileup groups service-desk tickets by their real root cause. Everything is invented. No real company, client, person, order number or site from any real desk.

## Setting
A logistics software provider runs a Jira Service Management desk. Its customers are e-commerce brands and 3PL warehouses that use its WMS/TMS to pick, pack and ship orders through carriers. Customers raise requests when something breaks. Real carriers can be named (Colissimo, Chronopost, GLS, DPD, Colis Privé, Mondial Relay, UPS, DHL Express, Asendia, Correos Express). Clients, people, sites, order numbers and tracking numbers are invented.

## Files (JSON, UTF-8)
`tickets.json`: an array, sorted by `created`:
```json
{
  "id": "T-001",
  "created": "2026-12-03T09:14:00+01:00",
  "requester": { "name": "Camille Roux", "email": "c.roux@example-brand.fr", "org": "Maison Liora" },
  "site": "Site 14 (Lyon)",
  "channel": "email | portal",
  "summary": "...",
  "description": "..."
}
```
`labels.json`: `{ "T-001": { "group": "G-gls-de-503" | null, "cause": "one line, plain English" } }`. A `null` group means a one-off with its own cause. Every ticket in one group shares one root cause.
`groups.json`: `{ "G-gls-de-503": { "cause": "...", "carrier": "GLS" | null, "start": "ISO time", "scope": "which clients/sites/countries are hit" } }`.

## What a group is
One root cause that produced several tickets. Examples of real-world classes:
- Carrier API outage or error for one carrier, sometimes one country: labels fail with 500/503/timeout.
- A carrier rule change or missing data: US DDP labels rejected because the sender EORI is missing; phone format rejected by one carrier; label count limit per shipment.
- A sales-channel connector break: Shopify or PrestaShop orders stop arriving in the WMS; orders imported with a payment status that blocks them.
- A platform incident: one warehouse site's label printing fails (disk full, DB access denied).
- Notification email outage: customers don't get ticket or shipping notifications.
- Stock sync gap: Shopify stock differs from WMS stock after a sync job failed.

## Realism requirements
- Languages: about 55% French, 35% English, 10% Spanish. Some mix languages, quote forwarded emails, or paste error text or JSON.
- Customers describe symptoms, not causes. They rarely name the carrier error code. Many say only "commande bloquée", "orders blocked" or "label error" plus an order number.
- Group sizes vary: some of 2 to 3, at least one of 15 or more, and one of 25 or more. Tickets in a group spread over hours or days and come from different clients and sites, written by different people in different styles.
- About 45% of tickets are one-offs (`group: null`): a single wrong address, a how-to question, a user access request, a feature wish, a single damaged parcel, a billing question.

## Hard cases (must be present, each several times)
- Same carrier, different causes: GLS Germany 503 outage vs GLS Italy tracking not updating. These must not merge.
- Same symptom, different carriers: "label error" from Colissimo EORI vs DPD label limit.
- Same client files two unrelated tickets on the same day.
- A one-off that mentions a carrier that also has an outage that week, but whose cause is different (an address typo).
- A ticket that belongs to a group but gives almost no detail ("still blocked, see previous email") where only the time, client and order pattern tie it in.
- A follow-up ticket from the same requester about the same incident (it belongs to the group).
- Two incidents with overlapping time windows.
- A vague ticket with nothing that links it to any group. It is a one-off and must stay one.

## Sizes
- Dev set: about 150 tickets over 10 days, with 8 to 11 groups.
- Holdout set: about 90 tickets over 7 days, with 6 to 8 groups. Different invented clients and sites, and partly different incident types from the dev set.
