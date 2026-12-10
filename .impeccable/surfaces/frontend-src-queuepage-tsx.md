---
version: 1
slug: "frontend-src-queuepage-tsx"
primary_target: "frontend/src/QueuePage.tsx"
related_targets: []
---

Scope: Pileup queue page (JSM agent view, Forge Custom UI). Mode: Operate. Audience: service-desk lead and agents at a logistics software provider or 3PL, mid-incident, desktop 1024–1600 px inside the Jira frame.
Job: see that many requests share one cause (fast storms and slow piles alike), confirm, tell every requester in their language, clear each request only when its order moves.
Proof: every pile states why its requests belong together in logistics words (carrier, error, country, span) and its blast radius (requests, clients, sites, orders).
Constraints: Atlaskit components only for controls; ADS tokens via @atlaskit/tokens (light+dark, refreshed theme); Atlassian Sans via host typography theme; new @atlaskit/icon set; no external egress; keyboard j/k/f/x.
Open decisions: who may fold/send (assume lead); order verification source (agent tick + customer portal confirm for demo).

## Direction contract
THESIS: The queue shows causes unfolding over time, not tickets in a list. It refuses the KPI-tile dashboard and the flat duplicate list; time is the axis because a slow pile and a fast storm look identical in a list and opposite on a timeline.
OWN-WORLD: Exactly today's Atlassian UI (2025–26 refresh): Atlassian Sans, refreshed ADS tokens, Atlaskit buttons, lozenges, tabs, dynamic table rows, new icons; neutral surfaces. The one bespoke element is the arrivals strip and sliver stack, drawn only with state tokens: danger = open pile hurting orders, warning = forming, success = verified, neutral = one-offs.
STORY: The lead sees one thick fast band and one long thin band side by side, opens the slow one, reads why and the blast radius, sends one update that goes out in each requester's language, then watches slivers turn green as orders verify.
FIRST VIEWPORT: Title row with plain counts; 7-day arrivals strip, one lane per pile plus a faint one-offs lane, now-line at right; below, selected pile: headline, state lozenge, two-line why/blast radius, member list fanned from a sliver stack on the left, update draft with the primary button "Send to N requesters" on the right. No scroll needed at 1440x900.
FORM: Structure 3+7 (timeline swimlanes + stack fan), owner-locked. seed: none (pinned) "c is better"
FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
