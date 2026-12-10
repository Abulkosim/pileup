# Shape brief: Pileup queue page (JSM agent view)

Status: a proposal for the owner's morning review. Made with impeccable `shape`. The owner was asleep and had asked me not to stop, so I skipped the interview, wrote PRODUCT.md from the brief, and marked every assumption (A).

## 1. Job and audience
- Mode: **Operate**.
- Who: a service-desk lead and agents at a logistics software provider or 3PL, at a desktop, in the middle of a carrier or integration break (A).
- Need: within minutes, see that 23 separate requests are one problem. Confirm it, tell everyone, and later close each ticket only when its order moves.

## 2. Outcome and proof
- Primary action: **Fold** a forming pile into one incident. Then **Send update** (one message, sent in each requester's language). Then **Verify and clear**.
- Success: the lead says "that's one incident" in under 10 seconds from opening the page.
- Proof on screen: every pile shows why its tickets belong together, in logistics words. For example: "GLS · HTTP 503 · Germany · 23 requests in 5 h · 14 clients · 212 orders".

## 3. Direction
- The visual world is fixed: **Atlassian Design System**, using its real tokens (`@atlaskit/tokens` 20.15, light and dark) and Atlaskit components. The page lives inside JSM and must feel native at first sight (A, from the owner's ask "unique and fits in").
- The one unmistakable element is **the pile itself**. Requests show as thin slivers that stack into a pile. A pile's height is its ticket count, and its colour is its state.
- Colour has one meaning: danger red = an open pile hurting orders, warning = forming, success = cleared, neutral = one-offs. Everything else stays quiet.

### Structures dealt (concept-seed, surface scope, operate mode, seed ref 1485a741)
My grounded list, best fit first:
1. Master-detail: piles on the left, the selected pile on the right.
2. Accordion feed of piles.
3. **Timeline swimlanes:** a 72-hour arrivals strip where each pile is a band that thickens as requests land, with the detail below.
4. **Lifecycle board:** columns Forming → Incident → Update sent → Verifying → Cleared. A pile is a card that moves right.
5. Blast-radius matrix: carriers × sites.
6. Before/after: the raw queue on the left, folded piles on the right.
7. **Stack gallery:** each pile is a physical stack of ticket slivers. The selected one fans open into its tickets.

The dice dealt **4 (lead), 7 and 3**. In the morning the owner picks from sketches built on real test-set content.

### Recommendation
**3 + 7 in one screen.** The top band is a 72-hour timeline where piles visibly form. That is the demo's story: watch the problem arrive. Below it, the selected pile is drawn as a stack that fans into its tickets.
- The board (4) is the most Jira-native, but it hides the time dimension, which is the whole insight.
- If the owner prefers "fits in" over "unmistakable", 4 is the safe pick.

## 4. Scope and boundaries
- Fidelity: production screen.
- Surfaces:
  - JSM `queuePage`: the main screen.
  - Request detail panel: "This request is in pile GLS 503 · 23 requests · why".
  - Rovo agent chat: no custom UI.
- Anti-goals:
  - No dashboard of KPI tiles.
  - No chart that isn't a decision.
  - No modal as the first thought.
  - No invented metrics.

## 5. States and ranges
- 0 piles: an empty state that teaches. "No piles. Pileup has read 41 requests in the last 72 h; each has its own cause." Plus the latest one-offs.
- Piles hold 2 to 200 requests. Up to 12 slivers are drawn, then "+188".
- 1 to 8 piles open at once.
- Error text is up to 400 chars and gets truncated with a reveal.
- Languages: FR, EN, ES and mixed.
- Loading: skeleton bands. LLM failure: "Couldn't read 2 requests; they're listed, not grouped."
- Permissions: an agent can propose and pull a request out; only a lead (A) folds and sends.

## 6. Interaction and layout
- Desktop first, 1280 px and up inside the Jira frame, down to 1024. No phone layout for this surface (A).
- Keyboard: j/k between piles, f to fold, x to pull a request out.
- Motion, 150–250 ms, state only:
  - A new request drops onto its pile.
  - Folding collapses the slivers into one block.
  - Clearing ticks the slivers green one by one as their orders verify.

## 7. Constraints and open decisions
- Forge Custom UI iframe, Atlaskit only for controls, tokens through `view.theme.enable()`.
- Open, for the owner:
  1. Pick the structure (recommendation: 3 + 7).
  2. Who may fold and send: lead only, or any agent?
  3. Is verifying an order Pileup's job? Pileup checks the order's status on its ticket, or the agent ticks it, or a webhook from the WMS sets it. The demo uses the agent tick plus an order status field.
