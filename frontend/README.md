# Pileup queue page (frontend)

The JSM agent queue page for Pileup, as a Forge Custom UI resource. Layout C from `design/sketches/c-timeline.html`: a 7-day arrivals strip with one lane per pile, then the selected pile, with its requests fanned out of a sliver stack and the update draft beside them.

Built with Atlassian's own components and tokens (Atlaskit), so it looks like today's Jira.

## Run it

Set `CHROME` to the path of your Chromium executable for the screenshot and drive scripts. Both write to `shots/`.

```sh
cd frontend
npm install
npm run fixture          # rebuild src/data/fixture.json from data/dev/raw.json
npm run build            # dist/index.html (Forge) + dist/preview.html (local preview)
node scripts/shots.mjs   # capture the queue at both sizes, the panel and the portal
node scripts/drive.mjs   # drive the story, proposals, panel and portal; check for clipped text
npm run dev              # live preview at /preview.html
```

Preview URL parameters (preview.html only):

| Param | Values | Shows |
|---|---|---|
| `state` | `empty`, `loading`, `error`, `long`, `told` | no piles, skeleton lanes, couldn't-read banner, longest headlines and client names, only piles whose people all heard from us |
| `theme` | `dark`, `light` | colour mode |
| `pile` | a pile id, e.g. `G-gls-de-labels` | open that pile first |
| `demo` | `offer`, `loading`, `fail`, `done`, `blocked` | the in-app demo load on an empty project: offered, already running (resumed), failing once on the 3rd batch, finished, not offered |
| `budget` | `1` | today's AI budget for the site is used (banner) |

Keyboard: `j`/`k` move between piles, `f` folds a forming pile, `x` pulls the focused request out of its pile.

## Wiring and surfaces

One bundle, three Forge modules (manifest.yml), picked by `moduleKey` in `src/main.tsx`:

| Module key | Surface | What it shows |
|---|---|---|
| `pileup-queue` | `jiraServiceManagement:queuePage` | the queue page |
| `pileup-request-panel` | `jira:issueContext` (about 400 px) | "This request is in a pile", the pile's size and why, this request's state, **Open Pileup** (router → module `pileup-queue`) |
| `pileup-portal-status` | `jiraServiceManagement:portalRequestViewAction` (about 600 px) | the customer's plain status in EN, FR or ES (from the user's locale), how many other customers reported the same problem (a count only: `others` from `getRequestStatus`), and **My orders are moving** / **Still blocked** |

- `src/data/forgeSource.ts` is the only file that names resolvers or builds their payloads (`RESOLVERS`). Agent calls go to the `resolver` function, typed by `PileupDefs` from `src/forge/contract.ts`; the portal calls `getRequestStatus` and `answerRequestStatus` on `portal-resolver`.
- The local preview (`preview.html`) uses `fixtureSource()` in `src/data/source.ts`: the same interface, with the fixture and local-only actions, so shots and `drive.mjs` work offline. The Forge entry page reads from the Forge resolvers.
- **Sending:** Send starts a 10 s countdown shown on the pile ("Going out in 7 seconds to FR 5 · EN 1 · ES 1") with **Undo** and **Send now**; the text is locked meanwhile and leaving the page cancels it. When it ends, the page re-reads who would receive it; if that changed, nothing is sent and the agent approves again. Then `sendUpdate` gets the bodies and `audience` (the request ids shown as recipients); a "joined since" refusal shows on the draft. A lost response is asked again (idempotent per pile and number), and if it stays unconfirmed the panel says so with **Check again**. Progress comes from `getSendStatus`, read again only after the last read settles (backoff on lost reads), counted per request (posted, failed, cancelled). Nothing is shown as sent until the send is done. Running send ids survive a reload of the tab.
- **Actions** in Jira change the page at once only where it is safe (fold, pull-out, ticks), then reload the view from the server; a refusal reloads instead of restoring an old snapshot. Undo applies only after the server agrees. Reloads are numbered so an older view never lands last, and a failed reload shows "This view may be out of date" with Retry.
- **Unfold** calls `unfold({ pileId })`, so it works for folds from any session. The flag's Undo right after a fold uses `undo({ decisionId })`.
- **Start verifying** opens the order checklist on this screen only; the pile becomes Verifying for everyone when the first tick is recorded. Each tick changes only its own request.
- **Clear the pile** calls `clearPile({ pileId })`. It is enabled once every request is verified; if the server still refuses (e.g. "Update 2 is still being sent."), its words show under the button and the pile stays in Verifying. Clearing claims no Jira request was closed.
- **Request text:** the queue view cuts descriptions at 600 characters. A member's summary is a reveal: it shows the description under the row and loads the full text with `getRequest` when the view cut it.
- **Request panel** loads only its request with `getRequestPile({ issueKey })`, not the whole queue.
- **Portal** answers go through `answerRequestStatus({ answer, comment?, submissionId })` on the portal resolver. The comment includes the answer and any note. If posting fails after the answer is recorded, the note stays on screen. After a lost response, a retry reuses its submission id if the answer and note are unchanged.
- **First screen:** Jira already shows the module title "Pileup" above the frame, so the page has no title of its own. It opens on one statement from the view, e.g. "62 of 92 requests come from 5 causes" (requests in piles / requests read / piles; "N requests, no shared cause yet" with no piles; a one-line pitch when nothing was read). Under it, one plain second statement counts people, not tickets: the distinct requesters (name and organization) in piles who have not been told yet, and how long the oldest of their requests has waited since it arrived ("16 people haven’t heard from us yet. The longest has waited 3 days."; "Everyone in a pile has heard from us." when all were told; nothing without piles). It is body large: below the headline, above the small meta line ("92 requests since Tue 1 Dec · 5 piles · 30 one-offs", proposals link).
- **Demo load:** on a project with no issues, when `getDemoStatus` says `none` and not `blocked`, the empty state offers one primary **Load demo requests**. While the state is `loading`, the page calls `loadDemoBatch` about every 20 s (`source.demoBatchMs`, counted from the end of the last call, so calls never overlap) and reloads `getQueueView` after each batch, so piles form on screen. Progress ("Creating demo requests: 40 of 150") shows in the empty card, or under the headline once piles exist. It stops on `done` (a flag; the view keeps refreshing for 5 minutes while Pileup reads the new requests) or on an error (its words, with **Try again**; a lost response is asked again twice first). A load found `loading` when the page opens is resumed. If `getDemoStatus` fails twice, nothing is offered. Logic in `src/lib/useDemoLoad.ts`.
- **AI budget:** when `QueueView.budgetReached` is true, an information SectionMessage says "Today’s AI budget for this site is used. New requests wait unread until tomorrow (UTC)."
- **Right after install** ("setting up its storage"), the queue page and panel show "Pileup is getting ready" with **Check again**; the portal asks anyone trying to answer during setup to try again in a minute.
- **Proposals** that touch no pile on screen (e.g. a new pile from one-offs) get their own list; a failed proposals read says so with Retry.
- **Not an agent:** when the backend refuses ("Only agents of SUP can use Pileup here."), the queue page and the panel show a designed "Pileup is for SUP agents" state with the backend's words and what to do; the portal shows a customer-worded "This status is for the person who raised the request" in EN, FR or ES. Never a stack trace. Preview: `?denied=1`.
- **Proposals** held for an agent (`listProposals`) appear on the pile they would change, as a quiet note: what would change, Pileup's reason, why it was held ("Held for you: countries differ (DE vs GB)"), and Accept / Decline. The title row says "1 proposal to review" and opens that pile. The preview's demo proposal (`src/data/fixture-proposals.json`) is the dev set's hard case: a one-off naming GLS that is an address typo.
- `public/pileup.svg` is the portal action's icon (monochrome stack, no tokens).

The three gaps listed in the previous round (portal answer, clearing a pile, unfolding an older fold) are closed by backend round 1.

More preview parameters: `?surface=panel&issue=T-090`, `?surface=portal&request=T-081&lang=fr`, `?others=0|1` (the portal's count of other customers, for the singular and none cases the fixture lacks), `?portal=fail|unposted|lost`, `?denied=1`, `?setup=1`, `?clear=refuse`, and the fault switches used by the round 3 checks: `?send=lost`, `?audience=changed|joined`, `?undo=refuse`, `?verify=slowfail`, `?inflight=1`, `?proposals=new|fail`, `?tz=Asia/Kolkata`. `DIST=<dir> node scripts/drive.mjs` runs the checks against another build.

## Stack and versions

React **18.3.1**. Every Atlaskit package accepts React 18 or 19 at the top level, but their shared dependencies (`@atlaskit/analytics-next`, `interaction-context`, `portal`, `browser-apis`) still declare `react ^18.2.0` only. With React 19, npm nested a second react-dom 18 under them and the page crashed at load. The locked build uses React 18. npm warns that `@atlaskit/analytics-next-stable-react-context` still expects React 16.

| Package | Version | Used for |
|---|---|---|
| @atlaskit/tokens | 20.15.0 | every colour, space, radius, font and motion value; light, dark, typography, spacing, shape themes |
| @atlaskit/app-provider | 8.3.0 | theme provider |
| @atlaskit/primitives | 23.0.0 | Box, Inline, Stack, Text, Pressable, xcss |
| @atlaskit/heading | 8.0.1 | headings |
| @atlaskit/button | 25.8.6 | new Button, IconButton, ButtonGroup (time window) |
| @atlaskit/lozenge | 17.0.12 | state lozenges (new semantic appearances) |
| @atlaskit/tabs | 21.3.2 | one draft per language |
| @atlaskit/textarea | 11.0.1 | the draft |
| @atlaskit/icon | 38.3.0 | new core icons (cross, undo, status-success) |
| @atlaskit/tooltip | 24.4.8 | full request text, full headline |
| @atlaskit/checkbox | 19.3.4 | "Moving" per order while verifying |
| @atlaskit/flag | 19.0.11 | confirmations with Undo |
| @atlaskit/section-message | 10.3.1 | couldn't-read banner |
| @atlaskit/skeleton | 4.4.5 | loading lanes |
| @atlaskit/visually-hidden | 4.4.0 | loading announcement, selection live region |
| @atlaskit/progress-bar | 5.3.7 | background send progress |
| @forge/bridge | 7.5.0 | `view.theme.enable()` in the Forge entry |
| vite / typescript | 8.4.2 / 7.0.2 | build |

`package.json` has no `"type": "module"` on purpose. Atlaskit's core icons ship as CommonJS with `__esModule`, and in a `type: module` package Vite 8 resolves their default import to the module object, which crashes React.

## Data

- `src/data/types.ts` is the view contract: `QueueView`, `PileView`, `MemberView`, `ArrivalView`, `WhyFact`, `BlastRadius`, `UpdateDraft`. Pile states are `forming | incident | update_sent | verifying | cleared`.
- `scripts/make-fixture.mjs` builds `src/data/fixture.json` from `data/dev/raw.json`. **It comes from the labels, not from the core:** piles are the dev set's ground-truth groups. In Jira, `src/data/forgeSource.ts` loads the core's output through `getQueueView`. The page shows a "Demo data" lozenge while `source.kind` is `labels`.
- Every number is computed by the script or by the page from the fixture: counts, spans, clients, sites, orders named, languages, verified and waiting. Why-facts carry the ids of the requests that support them, so their "n of N" counts stay true when a request is pulled out.
- Hand-written, and marked as such in the script: headline and signature wording per pile, the patterns that test each why-fact, each pile's demo lifecycle state, and the three drafts.

### Why "now" is Sun 6 Dec 2026, 15:00 (Paris)

Checked against the data. At that moment:

| Pile | Requests | First → last | Shape |
|---|---|---|---|
| GLS Germany labels failing | 25 | Tue 1 Dec 07:43 → Fri 4 Dec 09:46 | fast storm, thick band |
| Colissimo refuses US DDP | 9 | Thu 3 Dec 07:44 → Sun 6 Dec 12:56 | slow pile, long thin band (selected) |
| GLS Italy tracking stuck | 15 | Wed 2 Dec 07:03 → Sun 6 Dec 14:42 | slow, last request 18 min before now |
| DPD rejects big consignments | 6 so far | Fri 4 Dec 07:38 → Sun 6 Dec 11:17 | still forming |
| Shopify orders not in WMS | 7 | Tue 1 Dec → Wed 2 Dec | cleared |

That is 92 requests read and 30 one-offs. 14:00 (the first guess) would cut GLS Italy's last request; 15:00 keeps it. Requests after now are left out, so the fixture is a snapshot at that moment.

The dev set starts on Tue 1 Dec, so a plain 7-day window would be a quarter empty (Sun 29 Nov 15:00 to Tue 1 Dec 07:43). The strip starts no earlier than the day Pileup began reading, hatches the hours before the first request, and says "Pileup started reading Tue 1 Dec."

Demo rules, all in the script: a pile is folded when its 3rd request lands; an update goes out 1 h after the fold (and, for piles past their last request, 1 h after it); in the verifying pile, the first day's orders are the verified ones.

### Drafts

Colissimo (the selected pile) has FR, EN and ES drafts, each under 60 words (the script checks). They say what is known (Colissimo now asks for the sender's customs ID; our customs template doesn't send it yet), that we are fixing the template, that nothing changes for the client, and to reply with the order reference if one stays blocked. They promise no time and no closure rule. Other preview piles show an empty draft per language after folding. The live app uses templates in `src/forge/words.ts` at the repo root.

## Colour: two systems, one meaning each

Lozenges say the **lifecycle step**, so no two states look alike:

| State | Lozenge appearance | Means |
|---|---|---|
| Forming | `warning` (moved) | proposed by Pileup, waiting for the lead to fold |
| Incident | `danger` (removed) | folded, nobody told yet |
| Update sent | `information` (inprogress) | requesters told, waiting on the fix |
| Verifying | `discovery` (new) | checking each order |
| Cleared | `success` | every request verified, pile cleared |
| One-off | `neutral` | not grouped |

The drawn strip and sliver stack say the **orders**, the thing customers feel: red (`color.chart.danger`) = orders still stuck in an open pile, green (`color.chart.success.bold`) = orders verified moving, grey (`color.chart.neutral`) = one-offs. A pile still **forming** is only a proposal, so its band is an outline (`color.chart.warning.bold`) around a pale fill (`color.background.warning`), not a solid mass: in light mode that burnt orange sits close to the red, so the outline makes forming and incident differ by shape, not only hue, and a page of forming piles (a fresh demo) stays calm. A band fades to 35% after its last request once the pile has been quiet for a day. So a blue "Update sent" lozenge sits on a red band: the lead has spoken, the orders are still stuck. The strip header carries the legend. The mapping lives in `src/lib/tone.ts`.

## No truncated text

Nothing on the page ends in "…" at 1440 or 1024, in any state. Text is whole or not shown:

- Headlines are capped at the source: `HEADLINE_MAX` = 28 characters (`src/data/types.ts`, asserted in `make-fixture.mjs`). The core must respect it. The `long` state tests five long headlines within that limit.
- Lanes show at most two short facts, with the request count on the headline line: "7 not told · waiting 3 d" (requesters not told, and how long the oldest of their requests has waited) or "8 verified · 2 d ago". When a lane has no room for the newest request's age, screen readers still get it in the lane's label. The blast radius says the same for the selected pile ("Requesters 7  7 not told, longest waiting 3 days").
- Member rows and one-off rows grow to fit their summary and client name; the fan measures each row's centre, so curves still meet wrapped rows.
- The why line and blast radius are short titled items ("Carrier Colissimo 9 of 9"); names behind a count (clients, sites, orders) sit in a tooltip.
- `scripts/drive.mjs` checks 15 queue states at two sizes, plus the panel and portal. It fails on "…", ellipsis, line clamp or clipped nowrap text. A self-test proves the check catches a clipped line.

## Drafts and links

- Drafts live in `QueuePage` keyed by pile and update number, so switching piles never loses typing (checked in `drive.mjs`).
- Sending waits 10 s with Undo and Send now; it also warns about language tabs not opened yet.
- Request keys are links: `router.navigate('/browse/KEY')` from `@forge/bridge`, imported lazily because the bridge throws outside Jira. In the preview a flag says what would happen.

## Theme and font

- `src/main.tsx` (Forge): `view.theme.enable()` follows the Jira user's light or dark setting. If the theme call fails, it falls back to `setGlobalTheme` with light, dark, typography, spacing and shape.
- `src/preview.tsx` (local only): `setGlobalTheme({ light, dark, typography, spacing, shape })`, colour mode from `?theme=`, plus Atlassian Sans from `frontend/.local-fonts/AtlassianSans-latin.woff2`, added at runtime with `FontFace` so it is never bundled into `dist/`. Download it once:

  ```sh
  mkdir -p .local-fonts && curl -o .local-fonts/AtlassianSans-latin.woff2 \
    https://ds-cdn.prod-east.frontend.public.atl-paas.net/assets/fonts/atlassian-sans/v4/AtlassianSans-latin.woff2
  ```

**The production font is unverified.** In Jira, Atlassian Sans should come from the host's typography theme. Whether the font reaches a Custom UI iframe (and whether the app's CSP allows it) is not tested until this runs on a Jira site. Without it, the token font stack falls back to the system UI font.

## Tokens

Every colour, space, radius, font and motion value in `src/` comes from `@atlaskit/tokens`, through `token()`, xcss token names, or `var(--ds-*)` in `base.css`. There is no hex in `src/`.

- The drawn parts (bands, slivers, ticks, fan curves) use `color.chart.danger`, `color.chart.warning.bold`, `color.chart.success.bold` and `color.chart.neutral`. The bold variants are used for warning and success because the plain ones are under 3:1 on the light surface.
- Fixed pixel dimensions (lane heights, column widths, the 1600px page cap) are layout sizes, not spacing. ADS has no tokens for them.
- The key caps (`components/Kbd.tsx`) are drawn with tokens: Atlaskit has no public keyboard-key component.

## Not native (said plainly)

- **The arrivals strip, sliver stack and fan** are hand-drawn SVG. That is intended: it is the one bespoke element.
- **The member list** is a CSS grid styled like Dynamic Table rows, not `@atlaskit/dynamic-table`, because the fan measures each row to draw its curve.
- **The window control** (72 h / 7 days / All) is a `ButtonGroup` of new Buttons with `isSelected` and `aria-pressed`. Atlaskit has no public segmented control.
- **"Show N more" and request keys** are primitives `Pressable`s styled as links. The new Button has no link appearance without an `href`, and keys navigate through the Forge router, not an `href`.
- **Flags** are `@atlaskit/flag` inside the iframe. In Jira they should become `showFlag` from `@forge/bridge`, so they render in the host.
- **The Jira frame** (top bar, sidebar) is not drawn: the preview renders the iframe content only, full width. Inside Jira at 1440 the content area is narrower, about the 1024 shot.

## Files

- `src/QueuePage.tsx`: page state, actions (fold, unfold, send, verify, clear, pull out with undo), keyboard.
- `src/components/ArrivalsStrip.tsx`: lanes and the SVG bands.
- `src/components/PileDetail.tsx`, `MemberFan.tsx`, `UpdatePanel.tsx`: the selected pile.
- `src/components/EmptyPiles.tsx`, `UnreadBanner.tsx`, `LoadingPage.tsx`: the empty (with the demo offer), error and loading states.
- `src/components/DemoProgress.tsx`, `src/lib/useDemoLoad.ts`: the demo load's progress, error and batch loop.
- `src/data/variants.ts`: preview-only reshaping of the fixture for each state.
- `shots/`: screenshots from `scripts/shots.mjs` and `scripts/drive.mjs`.
