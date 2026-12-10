# Product

<!-- impeccable:product-schema 1 -->

Inferred facts are marked (inferred). The owner gave the brief on 2026-12-10 and asked me to proceed overnight without questions.

## Platform

web

A Forge app inside Jira Service Management (agent view), plus a Rovo agent.

## Stack

delegated: Forge Custom UI with React and Atlaskit (the Atlassian Design System components and tokens), with Forge functions, Forge SQL and Forge LLM on the backend. Why: Atlaskit is the component library people already use inside Jira, so controls feel native, and its tokens give light and dark themes for free. Custom UI, unlike UI Kit, allows the one custom visual the product needs (the pile).

## Users

- Primary: service-desk agents and their lead at a logistics software provider or 3PL. Their customers are e-commerce brands and warehouses that ship through carriers.
- Their situation: a carrier or integration breaks. Within an hour, many customers file separate requests ("commande bloquée", "labels failing", "orders not coming in"), in French, English and Spanish. Agents answer them one by one without knowing they share one cause.
- Secondary: the customer who filed a request and wants to know what's happening and when their orders move.

## Product Purpose

Pileup sees the cause behind many tickets.
- It folds requests that share one root cause into one incident and shows how far the cause reaches: clients, sites, orders, carrier.
- It sends one update to every affected requester, in their own language.
- It closes each request only after its order is confirmed moving again.

Success:
- Agents handle one incident instead of 40 tickets.
- Customers hear about the cause early.
- No ticket is closed while its order is still stuck.

## Positioning

- Built by someone who runs this desk: the problem comes from the owner's own service desk (real figures stay private until the owner approves them).
- Native JSM only lists "similar requests" one ticket at a time, and its AI alert grouping covers ops alerts on Premium, not customer requests.
- Pileup knows logistics nouns (carrier, site, order, label, EORI) and explains every grouping in those words.

## Operating Context

- The JSM agent queue, on a desktop, during an incident: time pressure and a rising count.
- Tickets arrive by email and portal, and quote forwarded emails and raw carrier errors.
- The lead decides whether to declare an incident. The agents answer customers.

## Capabilities and Constraints

- Forge only, with no external egress (it Runs on Atlassian). The LLM is Forge LLM, using Claude Haiku for extraction.
- Every grouping is explainable ("same carrier, same error, same country, 5 hours"). An agent can pull a ticket out of a pile, and Pileup learns nothing silently.
- Deadline: Codegeist 2026, 2026-12-22 12:00 PST. The judges install from a link on Rovo-enabled demo sites.
- Terminology: pile (a forming group), incident (a confirmed pile), blast radius, update, verify, clear.

## Evidence on Hand

- The owner's real desk: class patterns only. Nothing real ships in the app or the demo.
- Synthetic test sets in data/ (invented clients, sites and orders), with labels written by a different model family.
- No testimonials, customers or pricing exist. Don't invent any.

## Product Principles

1. Show the cause, not the count.
2. Never merge silently. Every fold shows why, and every fold can be undone.
3. Nothing is closed on a guess. Clearing a ticket needs its order verified.
4. Speak the customer's language, literally.
5. Native first: it should feel like part of JSM on the first look and be unmistakable on the second.

## Accessibility & Inclusion

- WCAG 2.2 AA (inferred): ADS tokens for contrast, light and dark themes, full keyboard use, and no meaning carried by colour alone.
