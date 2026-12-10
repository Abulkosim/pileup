# Forge platform research for Codegeist 2026

Retrieved 2026-12-10. Each claim has a source and a date. The "src date" is the changelog or post date where the page shows one. Otherwise it is the retrieval date (2026-12-10). **[UNVERIFIED]** marks anything I could not confirm from a primary source. I did not fill gaps from memory.

Main sources:
- Forge changelog, read in full for 2026 through its JSON feed (294 entries, 2026-01-01 to 2026-12-10): https://developer.atlassian.com/platform/forge/changelog/ (feed: `https://dac-changelogs.services.atlassian.com/changes?apiGroups=forge-core-platform,forge-jira-cloud-platform,forge-jsm-cloud,forge-jsw-cloud,forge-confluence-cloud&offset=N&limit=100`)
- Forge docs on developer.atlassian.com (DAC), fetched 2026-12-10.

---

## 0. Codegeist 2026 facts that affect platform choice

- Deadline **2026-12-22 12:00 PM PT**. Solo entries are allowed. Prize pool is $120,000. Tracks: Software teams, Business teams, Specialized industries. There are four $1,500 bonus awards: **Best Rovo Agent, Best MCP App, Best Teamwork Graph Integration, Best Marketplace Published App**. Source: https://community.developer.atlassian.com/t/heads-up-developers-codegeist-2026-is-officially-open/103506 (Atlassian post by LarsKlint, 2026-10-28).
- The Luma build-session page (Devpost Events) says "24 bonus prizes of $1,500". It describes the focus as Forge apps that use "connected context from Jira, Confluence, JSM, Bitbucket, Teamwork Graph, or Rovo". Devpost URL: https://codegeist2026.devpost.com/. Source: https://luma.com/6t1ji0in (retrieved 2026-12-10).
- **[UNVERIFIED]** I could not read the official rules, judging criteria, submission requirements, or whether there is a Runs on Atlassian bonus. Devpost returned 403 to automated fetches. Read https://codegeist2026.devpost.com/rules by hand.
- For reference only, not 2026: the 2025 edition had a Runs on Atlassian bonus. Search snippets give conflicting amounts ($1,000 x4 vs $2,000 x6), and I did not verify either. Judging in 2025 was idea quality, implementation, and potential impact. Do not assume these carry over to 2026.

---

## 1. What's new in Forge in 2026

Status labels are copied from the changelog. Entries in **bold** are the strongest showcase candidates for Codegeist.

| Date | Change | Status | Source |
|---|---|---|---|
| 2026-01-01 | Forge consumption pricing in effect (free monthly allowance, overage billed) | GA | changelog CHANGE-2995 |
| 2026-03-02 | Forge MCP Server (Forge docs for coding agents) | GA | CHANGE-3077 |
| 2026-03-23 | Forge bridge `rovo.open()` (open Rovo chat with a given agent and prompt) | GA | CHANGE-3113 |
| 2026-03-27 | Feature flags | GA | CHANGE-3119 |
| 2026-03-30 | JSM portal module display conditions | GA | CHANGE-3122 |
| 2026-04-29 | A2A in Jira (`rovo:agentConnector`) | EAP | CHANGE-3128 |
| **2026-05-04** | **Teamwork Graph connectors (`graph:connector`): ingest third-party data into the graph** | **GA** | CHANGE-3202 |
| 2026-06-01 | Forge embedded macros (Confluence) | GA | CHANGE-3256 |
| 2026-06-05 | Dynamic modules; customer-managed egress/remotes | Preview, then GA 2026-10-12 | CHANGE-3267/3212/3512 |
| 2026-06-29 | Forge Realtime (pub/sub channels) | GA | CHANGE-3326 |
| 2026-06-30 | `customerServiceManagement:crmImport`, `queuePage`, `requestDetail` (CSM) | GA | CHANGE-3325/3269/3275 |
| **2026-07-30** | **Forge LLMs (Atlassian-hosted Claude models)** | **GA** | CHANGE-3365 |
| 2026-08-03 | `global:fullPage` module | Preview | CHANGE-3374 |
| 2026-08-03 | Forge Containers (bring your own container image; eligible for Runs on Atlassian) | Developer Preview | CHANGE-3357 |
| 2026-08-06 | Teamwork Graph callable from frontends (`requestTeamworkGraph`) | EAP, then Preview 2026-11-11 | CHANGE-3364/3565 |
| **2026-08-14** | **`rovo:mcp` module: expose Forge actions as MCP tools in Rovo Studio** | **Preview** | CHANGE-3400 |
| 2026-08-21 | `forge site provision`: demo dev site with Jira, Confluence, JSM and Rovo | Announcement | CHANGE-3399 |
| 2026-08-25 | Rovo Agent Connector moved to Preview (A2A 1.0 only) | Preview, then GA 2026-09-28 | CHANGE-3405/3484 |
| 2026-09-22 | New Jira dashboards modules `dashboards:widget`, `dashboards:backgroundScript` (legacy gadgets deprecated) | GA | CHANGE-3453/3454 |
| 2026-09-30 | `dashboard:filters` | EAP | CHANGE-3485 |
| **2026-10-01** | **`rovo:mcp` tools reachable from external MCP clients (Claude, Cursor, Codex) at `https://mcp.atlassian.com/forge/<appId>`** | **Preview** | CHANGE-3495 |
| **2026-10-02** | **`rovo:skill` module (SKILL.md playbooks for Forge agents)** | **Preview** | CHANGE-3499 |
| 2026-10-02 | Forge LLM tokens-per-minute limit raised 50k to 500k | — | CHANGE-3497 |
| **2026-10-15** | **Teamwork Graph Consumption API (curated queries + persisted Cypher, granular `read:graph:*` scopes)** | **Preview** | CHANGE-3448 |
| 2026-10-16 | Forge Global Apps (installed per unit, not per product) | EAP | CHANGE-3523 |
| 2026-10-21 | `jira:fullPage` / `confluence:fullPage` removed (use `global:fullPage`) | Removed | CHANGE-3487 |
| **2026-11-02** | **`global:ui`: standalone app with its own sidebar, app-switcher entry, and Rovo search that prioritises the app's Teamwork Graph objects** | **Preview** | CHANGE-3548 |
| 2026-11-20 | `jira:globalPage` supports anonymous and unlicensed users | — | CHANGE-3582 |
| 2026-11-23 | Forge LLMs add Claude Opus/Sonnet/Haiku 5.5 | — | CHANGE-3592 |
| 2026-11-23 | Forge CLI non-interactive mode | — | CHANGE-3599 |
| 2026-11-24 | UI Kit worker runtime (UI Kit in a web worker, not an iframe) | EAP | CHANGE-3624 |
| 2026-11-27 | New `app.rovo` manifest field (tag ≤8 chars, description, keywords) required for apps with `rovo:skill`/`rovo:mcp`. **Enforced 2027-01-05.** Skill names ≤55 chars. | Announcement | CHANGE-3601 |
| 2026-12-07 | Node.js 26 runtime (`nodejs26.x`, CLI ≥16.1.0) | — | CHANGE-3665 |
| 2026-12-09 | A2A push notifications for `rovo:agentConnector` (tasks up to 1 h) | — | CHANGE-3522 |
| 2026-12-10 | Forge Object Store (files up to 1 GB, frontend upload components) | GA | CHANGE-3593 |

Upcoming dates that matter:
- From **2027-02-01**, development environments are deleted 90 days after the last deploy. Staging is 180 days. Production is never deleted. Source: CHANGE-3616 (2026-12-01).
- The `app.rovo` field is enforced from 2027-01-05. Add it now if the app uses `rovo:skill` or `rovo:mcp`. Source: CHANGE-3601.

---

## 2. Rovo agents in Forge

### `rovo:agent` module
Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ (retrieved 2026-12-10)
- Fields:
  - `key`, `name` (≤30 chars), `description`, `icon`
  - `prompt` (inline or `resource:` file)
  - `conversationStarters[]`, `actions[]`
  - `skills[]` (rovo:skill keys, Preview)
  - `followUpPrompt`
- Data access: an app agent sees only the workspace the app is installed in. For cross-product data, use multiple-app compatibility.
- Where agents are invoked:
  - Rovo Chat side panel (Jira, Confluence)
  - `/ai` toolbar in the Confluence editor and the Jira issue editor
  - Automation rules (Jira, Confluence). These run asynchronously, take an extra prompt per rule, and pass output to later steps via smart values.
  - Programmatically from app UI via `rovo.open({type:"forge", agentName, agentKey, prompt})`.
- Guidance: `prompt` holds role, tone and boundaries. A `rovo:skill` holds task procedures and multi-step orchestration. An `action` is one executable operation.

### Actions (`action` module)
Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
- Declared with `actionVerb` (GET, CREATE, UPDATE and so on) and typed `inputs`.
- The function gets `payload` (the inputs, plus a context object with `issueKey`/`contentId` when invoked from an issue or page) and `context` (the user's `accountId`).
- The same `action` module also serves Automation. See section 10.
- Timeout is **55 s** (web trigger, action and `rovo:agentConnector`). Source: https://developer.atlassian.com/platform/forge/limits-invocation/

### Skills (`rovo:skill`, Preview since 2026-10-02)
Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/
- Each skill is a directory with `SKILL.md` in Agent Skills spec format, plus optional reference files and dependencies on actions from the same app.
- The name is 1–55 chars. Keep the body to 500 lines or fewer.
- Not supported: skill-to-skill dependencies and executable scripts.
- Agents pick a skill by its description. You cannot invoke one explicitly.
- Forge skills also appear for custom agents in Rovo Studio (CHANGE-3436). Support in Rovo Chat is "as support becomes available" (CHANGE-3601), so it is not live yet.

### Agent Connector (`rovo:agentConnector`, GA since 2026-09-28)
Source: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent-connector/
- Brings an agent hosted outside Atlassian into Jira over A2A 1.0 (JSON-RPC). Users can assign it work items, @mention it, and chat with it.
- Timeouts:
  - Sync call: 55 s
  - SSE stream: 15 min
  - Chat trigger: 30 min
  - Work-item trigger: 60 min
  - Push-notification tasks: up to 1 h
- This requires a remote backend, so it **egresses data and is not a Runs on Atlassian fit**. That is my inference from the ROA rules in section 6.

### Rovo availability on free and dev sites (critical risk)
- Rovo credits come with "all **paid** Jira, Confluence, Service Collection and Teamwork Collection cloud subscriptions". Rovo cannot be enabled where the org was registered with a **generic email domain**. Source: https://support.atlassian.com/rovo/docs/rovo-usage-limits/ (retrieved 2026-12-10). The page does not mention dev or sandbox sites.
- Several Codegeist 2026 entrants report that **free developer sites show no Rovo Chat and no agents**:
  - https://community.developer.atlassian.com/t/rovo-chat-agents-not-available-on-free-developer-site-for-codegeist-2026/103526 (2026-10-28)
  - https://community.developer.atlassian.com/t/forge-rovo-agent-installed-but-rovo-not-visible-on-free-dev-site-codegeist-2026/103668 (2026-11-03)
  - https://community.developer.atlassian.com/t/forge-rovo-agent-deployed-but-no-rovo-chat-or-browse-agents-on-a-new-development-site/103783 (2026-11-09)
  - https://community.developer.atlassian.com/t/rovo-disabled-on-site-despite-teamwork-collection-premium-cant-test-forge-rovo-agent-codegeist-2026/103575 (2026-10-30; same problem even on a Premium trial)
  - No Atlassian staff answer appears in any of these threads.
- **Workaround:** a Forge **demo development site**. `forge site provision`, then `forge deploy`, then `forge install --demo-site`. Docs say it includes "enterprise editions of Jira, Confluence, Jira Service Management, and Rovo" with seeded data. One per developer, active 90 days. The pool can hit capacity.
  - Sources: https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/ and CHANGE-3399 (2026-08-21).
  - One community user confirmed their agent showed up in Rovo Chat on a demo site and its actions ran. The same user saw `Status: FAILED` printed on CLI 14.2.0 even though the site was created (thread 103668, 2026-11-11).

### Rovo Chat, Studio, Dev
- **Rovo Studio** is a builder for agents, automation flows, and no-code apps. Studio apps "can be brought into the Forge CLI to continue development with code". Sources: https://support.atlassian.com/rovo/docs/what-is-rovo-studio/ and the Team '26 blog https://www.atlassian.com/blog/company-news/rovo-studio-team-26 (2026-05-06), which says Studio Apps are Beta and agents can use MCP skills. Forge `rovo:mcp` tools and `rovo:skill` skills show up in Studio under Connected Apps (CHANGE-3400, CHANGE-3436).
- **Rovo Chat billing:** each user message costs 10 credits on the basic tier. The premium tier is variable. Pay-as-you-go starts 2026-12-03. The customer org pays Rovo credits, not the app developer. Sources: rovo-usage-limits page above; https://developer.atlassian.com/platform/forge/forge-platform-pricing/
- **Rovo Dev** is Atlassian's coding agent and CLI (`acli rovodev run`). It needs a paid Rovo Dev Standard subscription. It can connect to the Forge MCP Server. **[UNVERIFIED for 2026 specifics]**: this comes from search snippets of https://support.atlassian.com/rovo/docs/rovo-dev-cli-quickstart-guide and the Forge MCP doc. It is not a Forge module and is irrelevant to the app itself.

---

## 3. Forge LLMs (Atlassian-hosted LLM API)

Sources:
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/
- https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/
- https://developer.atlassian.com/platform/forge/limits-llm/
- All retrieved 2026-12-10.

**Status and setup**
- GA since 2026-07-30 (CHANGE-3365). SDK is `@forge/llm` (`chat`, `list`). Declared with the `llm` manifest module.
- Apps that use it **keep the Runs on Atlassian badge**.
- Adding it to an existing app is a major version upgrade, which needs admin approval.

**Active models** (call `list()` instead of hard-coding IDs):

| Tier | Model IDs |
|---|---|
| Haiku | `claude-haiku-4-5-20251001`, `claude-haiku-5-5` |
| Sonnet | `claude-sonnet-4-6`, `claude-sonnet-5`, `claude-sonnet-5-5` |
| Opus | `claude-opus-4-6`, `claude-opus-4-7`, `claude-opus-4-8`, `claude-opus-5`, `claude-opus-5-5` |

`claude-sonnet-4-5-20250929` is deprecated and was due for removal 2026-11-30 (CHANGE-3602).

**Limits per installation**

| Limit | Value |
|---|---|
| Requests per minute | 100 |
| Tokens per minute, per model | 500,000 |
| Max inference time | 5 min (needs the Async events API with timeout ≥5 min; otherwise the normal function timeouts apply) |
| Context window, Haiku (in/out) | 200K / 64K |
| Context window, Sonnet and Opus (in/out) | 1M / 128K |

**Cost**
- There is **no free allowance (0 credits)**. Input credits cost $0.10 and output credits $0.50.
- Per 1M tokens (input/output):

| Model | Input | Output |
|---|---|---|
| Opus 5.5 | $4 | $20 |
| Opus 5 / 4.8 / 4.7 / 4.6 | $5 | $25 |
| Sonnet 5.5 / 5 | $2 | $10 |
| Sonnet 4.6 | $3 | $15 |
| Haiku 5.5 | $0.50 | $2.50 |
| Haiku 4.5 | $1 | $5 |

- The **developer pays**, so the app must sit in a developer space with active billing details (CHANGE-3261, 2026-06-01).

**Dev sites:** availability is not tied to site type. Since Preview it is "available to all developers as a billable capability". **[UNVERIFIED]** I found no doc saying dev-environment usage is free. Budget a few dollars and set up billing before the demo.

---

## 4. MCP: Atlassian Rovo MCP Server, Forge MCP, `rovo:mcp`

There are three separate things:

1. **Atlassian Rovo MCP Server** (consume Atlassian from outside). Endpoint `https://mcp.atlassian.com/v2/mcp`, OAuth 2.1 or API token. Covers Jira, Confluence, JSM (ops alerts, on-call), Bitbucket, Loom, Goals/Projects/Teams, Teamwork Graph, Rovo Search and code search. Uses a small primary tool set plus a `discover` tool. Some tools consume Rovo credits; most are 1–10 credits per call. Source: https://developer.atlassian.com/cloud/rovo-mcp/ (retrieved 2026-12-10).
2. **Forge MCP Server**, a docs and knowledge server for coding agents. GA 2026-03-02. URL `https://mcp.atlassian.com/v1/forge/mcp`. A dev tool, not an app capability. Source: https://developer.atlassian.com/platform/forge/ai-development-toolkit/forge-mcp/
3. **`rovo:mcp` module: a Forge app *exposes* MCP tools.** Preview.
   - Each tool is an existing `action`. At most one `rovo:mcp` module per app and at most 50 tools.
   - Tools appear for Rovo Studio custom agents.
   - Since 2026-10-01 (Preview) they are also reachable from external MCP clients at **`https://mcp.atlassian.com/forge/<appId>`** via OAuth 2.1. This is **off by default**: a site admin enables it per installation under Admin → Apps → Sites → Connected apps.
   - Calls run under the invoking user's permissions.
   - Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/ and CHANGE-3400, CHANGE-3495, CHANGE-3601.
   - Required from 2027-01-05: `app.rovo` with tag, description and keywords. Tools may be grouped under a `discover_<tag>_...` tool.

**Can a Forge app *consume* external MCP tools?** **[UNVERIFIED / not found]** I found no Forge module or API for that. A Forge function could in principle call an MCP server over HTTP through declared egress, but that breaks Runs on Atlassian, and no doc covers it. Rovo Studio agents can use third-party MCP skills from an admin-connected gallery (Team '26 blog; https://www.atlassian.com/blog/announcements/rovo-mcp-gallery, which I did not open). That is a Studio feature, not a Forge one.

---

## 5. Teamwork Graph (TWG)

- **What it is:** "Atlassian's unified data layer that connects teamwork data from across Atlassian apps … as well as external tools". There are two ways to integrate: read through the API, or write through connectors. Source: https://developer.atlassian.com/platform/teamwork-graph/
- **Read API:** Preview since 2026-10-15 (CHANGE-3448). One GraphQL endpoint, `POST https://<site>.atlassian.net/gateway/api/graphql/twg`.
  - From the Forge backend: `api.asUser().requestTeamworkGraph(query)`.
  - From the frontend: `requestTeamworkGraph()` in `@forge/bridge` (Preview since 2026-11-11, always runs as the user).
  - Echo test: `query { echo(myString:"hi") }`.
  - Sources: https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/ and https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestTeamworkGraph/
- **Curated queries:** typed fields that need no registration. Source: https://developer.atlassian.com/platform/teamwork-graph/curated-queries/
  - Users: `atlassianUserAssignedJiraWorkItems`, `atlassianUserReportedJiraWorkItems`, `atlassianUserPullRequests`, `atlassianUserGoalsAndProjects`, `atlassianUserInTeams`, `atlassianUserRecentlyViewed`, `atlassianUserWorkQuery`, `atlassianUserLinkedExternalCalendarEvents`
  - Teams and spaces: `atlassianTeamMembers`, `spacesByAtlassianTeam`, `atlassianTeamsBySpace`, `jiraSpaceWorkItems`
  - Work items: `jiraWorkItemComments`, `jiraWorkItemGoals`, `jiraWorkItemLinkedExternal{Designs,Deployments,PullRequests}`
  - Goals: `atlassianGoalUpdates`
  - Confluence: `confluencePage{Contributors,Creator,Owners,LinkedConfluencePages}`
  - Loom: `atlassianUser{Linked,Created}LoomVideos`, `atlassianUserLinkedLoomMeetings`
  - All return Relay pagination and are permission-filtered.
  - The schema is the catalog: `GET …/gateway/api/graphql/twg/schema`.
- **Persisted Cypher queries:** register in the Query Builder (https://teamwork-graph.atlassian.com/query-builder) or via REST. Then call `customQuery(queryKey, queryParams)`. **Raw `cypherQuery` is unavailable to new apps.** New keys take about a minute to propagate (`QUERY_NOT_FOUND` until then). Source: https://developer.atlassian.com/platform/teamwork-graph/persisted-cypher-queries/
- **Scopes:** `read:graph:<object>:<product>`. Declare one for every object in a traversal, including intermediate ones. Missing scopes fail silently and return empty results. Source: https://developer.atlassian.com/platform/teamwork-graph/scopes/
  - Notable scopes include `issue:jira`, `issue-worklog:jira`, `sprint:jira`, `version:jira`, `page:confluence`, `space:confluence`, `video:loom`, `meeting:loom`, `goal:atlassian`, `project:atlassian`, `team:atlassian`, `user:atlassian`, and `component:compass`.
  - External objects: `work-item`, `document`, `message`, `conversation`, `calendar-event`, `deal`, `customer-org`, `customer-contact`, `deployment`, `pull-request`, `repository`, `build`, `vulnerability`, `design`, `video`.
  - Also **`assets-object:atlassian`**, which suggests JSM Assets objects are in the graph. **[UNVERIFIED]** whether a curated query exists for them.
- **Connectors (write):** the `graph:connector` module, **GA 2026-05-04**, with `@forge/teamwork-graph`. Ingests external data mapped to standard object types. The data then shows up in Rovo Search, Rovo Chat, agents, Smart Links and analytics. Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/teamwork-graph-connector/ and https://developer.atlassian.com/platform/teamwork-graph/object-types/
  - Indexed in Rovo Search and Chat: Branch, Calendar event, Comment, Commit, Conversation, Customer organization, Dashboard, Deal, Design, Document, Message, Project, Pull request, Repository, Space, Video, Work item.
  - Not indexed: Build, Deployment, Software service, Test (all variants).
  - Org-level third-party connectors (Google Drive, GitHub and so on) are set up by admins: https://support.atlassian.com/organization-administration/docs/manage-rovo-connectors/ (not opened).
- **Related modules:** `graph:smartLink` (Teamwork Graph Smart Link; tutorial https://developer.atlassian.com/platform/forge/build-a-smart-link-app/). `global:ui` search also prioritises the app's TWG objects (CHANGE-3548).
- **[UNVERIFIED]** whether TWG needs Rovo to be enabled on the site, and whether it works on free dev sites. Test on the demo site.

---

## 6. Runs on Atlassian (ROA)

Source: https://developer.atlassian.com/platform/forge/runs-on-atlassian/ (retrieved 2026-12-10)

- **Criteria:**
  1. Exclusively Atlassian-hosted compute and storage.
  2. Data residency that matches the host product.
  3. Admin control over external egress.
- The app **must not egress data**, except for analytics that carry no in-scope end-user data.
- The badge is applied automatically on Marketplace. Check with the Forge CLI `eligibility` command (https://developer.atlassian.com/platform/forge/cli-reference/eligibility/).
- These stay ROA-compatible: Forge LLMs (the docs state it), Forge Containers (CHANGE-3357), KVS/Custom Entities/SQL/Object Store, Realtime, and TWG via `requestTeamworkGraph` (an Atlassian API).
- These break it: `rovo:agentConnector` remotes, Forge Remote backends, and any `permissions.external.fetch.backend` to non-analytics domains. This is my inference from the criteria.
- Third-party feature-flag allowlists (Statsig, LaunchDarkly) were dropped for ROA apps from 2026-07-28. Use Forge Feature Flags instead (CHANGE-3186).
- **Why it matters for Codegeist:** the 2026 announcement does not list an ROA bonus. Its four bonuses are Rovo agent, MCP app, TWG integration, and Marketplace-published. **[UNVERIFIED]** the 2026 Devpost rules may still mention ROA. Even without a prize, "no egress, all Atlassian-hosted, uses Forge LLM" is a strong security story for judges, and it is the only path to the badge if the app goes on Marketplace.

---

## 7. Forge UI options and modules

**UI Kit vs Custom UI**
- **UI Kit** (https://developer.atlassian.com/platform/forge/ui-kit/): React with `@forge/react` components rendered natively. No raw HTML or DOM.
  - New in 2026: charts with custom colours, Tile, AtlassianIcon/Tile, file-upload components (Preview), routing (Preview), `useTheme`, Object Store upload/download components (GA 2026-12-10).
  - A worker runtime is in EAP (CHANGE-3624).
- **Custom UI** (https://developer.atlassian.com/platform/forge/custom-ui/iframe/): any static web app in a sandboxed iframe.
  - The iframe feature policy allows **camera**, microphone, clipboard-write, display-capture and fullscreen. That is relevant for barcode scanning; my inference is that it only works in Custom UI.
  - Bundle limits: 100 MB per resource, 50 resources, 1 GB and 25k files total (CHANGE-3025).

**Module catalogue** (from the DAC nav, retrieved 2026-12-10, https://developer.atlassian.com/platform/forge/manifest-reference/modules/)

- **Jira:**
  - Pages: admin page, global page (now allows anonymous and unlicensed users), project page, project settings page, personal settings page (Preview)
  - Issue view: issue panel, issue context, issue glance (deprecated 2026-05-05), issue action, issue activity, issue view background script, issue navigator action (Preview)
  - Board, backlog and sprint actions; command palette (Preview)
  - Fields and search: custom field, custom field type, JQL function, entity property, entity property set (new 2026-11-13)
  - Permissions: global permission, project permission
  - Workflow: workflow validator, condition and post function (Preview); action validator (Preview)
  - Other: global background script (Preview), time tracking provider (Preview), UI modifications
  - Legacy dashboard gadget and dashboard background script (deprecated)
- **Dashboards (new, GA 2026-09-22):** `dashboards:widget`, `dashboards:backgroundScript`, `dashboard:filters` (EAP), gadget migration (Preview).
- **Global (new):** `global:fullPage` (Preview), `global:ui` (Preview).
- **JSM:**
  - Portal: portal header, footer, subheader, request detail, request detail panel, request create property panel, request view action, user menu action, profile panel
  - Agent side: queue page, organization panel, UI modifications (portal and agent view)
  - **Assets import type**
- **CSM** (Customer Service Management): queue page, request detail, CRM import.
- **Confluence:** macro (including embedded/static macros), global page, global settings, space page, space settings, content action, content byline item, content property, context menu, custom content, page banner, homepage feed, attachment action, background script.
- **Compass:** admin page, component page, data provider, global page, team page.
- **Bitbucket:** merge check, deployment check, Dynamic Pipelines provider, repo/PR/workspace pages, cards and actions.
- **Jira Software providers:** dev info, build, deployment, feature flag, remote link, security info.
- **Rovo:** `rovo:agent`, `rovo:skill`, `rovo:agentConnector`, `rovo:mcp`, `action`.
- **Teamwork Graph:** `graph:connector`, `graph:smartLink`.
- **Automation:** `automation:actionProvider` with `action`.
- **Core:** function, trigger, scheduledTrigger, webtrigger, consumer (queues), sql, objectStore, llm, apiRoute (app REST APIs, Preview 2026-01-19), preUninstall.
- **Loom: no Forge modules found** in the nav or the 2026 changelog. Loom data is reachable only via TWG (video and meeting scopes) and the Rovo MCP Server. **[UNVERIFIED]** that no Loom module exists elsewhere.
- Rovo bridge (`rovo.open`) works in all Jira and Confluence modules, but in JSM only in `organizationPanel` and `queuePage`. Source: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/

---

## 8. Hard limits

Retrieved 2026-12-10.

**Invocation** (https://developer.atlassian.com/platform/forge/limits-invocation/)

| Limit | Value |
|---|---|
| Rate per user | 1,200 per minute |
| Rate per installation | 7,000 per minute and 300 per second (CHANGE-3420, 2026-09-01) |
| Timeout, UI invocations (incl. Forge Remote UI) | **25 s** |
| Timeout, web trigger / action / agentConnector | **55 s** |
| Timeout, async consumer / scheduled trigger | 55 s default, up to **900 s** via `timeoutSeconds` |
| Timeout, events sent to a Forge Remote backend | 5 s |
| Single outbound request in a long-running function | 180 s |
| Memory | 512 MB default, 1,024 MB max (`memoryMB`). RFC-152 proposes more (CHANGE-3538). |
| `/tmp` | 512 MB |
| Invocation payload | 5 MB |
| Frontend `invoke` request / response | 500 KB / 5 MB |
| Egress requests | 100 per runtime minute per invocation (excludes `requestJira`/`requestConfluence`) |
| Logs | 100 lines per runtime minute, 200 KB per invocation |

**Async events / queue** (https://developer.atlassian.com/platform/forge/limits-async-events/, https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/)
- `Queue` from `@forge/events`.
- 50 events per push, 500 events per minute, 200 KB per request (100 KB per event for long-running consumers).
- `delayInSeconds` up to 15 min. Cyclic push chain up to 1,000.
- Async invocations have been **billable since 2026-07-01** (CHANGE-3328).

**Scheduled triggers** (https://developer.atlassian.com/platform/forge/limits-scheduled-trigger/, module page)
- Intervals: `fiveMinute`, `hour`, `day`, `week`. Max 5 per app, and only 1 can be `fiveMinute`.
- No user context. No retry. Occasional duplicate runs. The first run is about 5 min after deploy.

**KVS / Custom Entities** (https://developer.atlassian.com/platform/forge/limits-kvs-ce/)
- Rate: 1,000 RPS. 4,000 reads and 4,000 writes per minute, counted in 10 KB units.
- Keys: ≤500 chars. Values: ≤240 KiB, depth 31.
- Transactions: ≤25 ops, 4 MB.
- Custom Entities: 20 entities per app, 7 indexes and 50 attributes each.
- Batch get/delete available (CHANGE-3050).

**Forge SQL** (https://developer.atlassian.com/platform/forge/limits-sql/)
- TiDB. No foreign keys. One statement per call.
- Storage per install: 1 GiB in production, 256 MiB staging, **128 MiB development**.
- 200 tables. 150 DML RPS. 25 DDL per minute.
- Row ≤6 MiB. Per-query memory 16 MiB. Request 1 MiB, response 4 MiB.
- Timeouts: SELECT 5 s, write 10 s, DDL 20 s.
- Adding SQL to an existing app is a major version upgrade.

**Object Store** (https://developer.atlassian.com/platform/forge/limits-object-store/)
- Objects up to 1 GB. 5,000 requests per minute. 1,000 presigned URLs per second. URLs valid 1 h.
- GA 2026-12-10.

**Realtime:** 50 ops per second per installation (CHANGE-3326).

**Web triggers** (https://developer.atlassian.com/platform/forge/limits-web-trigger/)
- Get: 1,000 per minute. Create: 500 per minute. Delete: 500 per minute.

**App limits** (https://developer.atlassian.com/platform/forge/limits-app-developer/)

| Limit | Value |
|---|---|
| App size | 100 MB |
| Modules per app | 150 |
| Environments per app | 25 |
| Apps per developer | 100 |

- Note a docs conflict: this page says 10 resources per app, while the resource-limits page and CHANGE-3025 say 50.
- Environment variables: 50 plain and 10 secret per environment, 3 KB each (CHANGE-3557).

**Egress** (https://developer.atlassian.com/platform/forge/runtime-egress-permissions/)
- Every external domain must be declared under `permissions.external.fetch.backend` (or `client`), optionally with `category: analytics` and `inScopeEUD: false`.
- Customer-managed egress lets admins add or restrict domains (GA 2026-10-12).
- Undeclared fetches fail.

**Pricing** (https://developer.atlassian.com/platform/forge/forge-platform-pricing/)
- Free per app per month:
  - Functions: 200,000 GB-s
  - KVS: 0.1 GB reads and 0.1 GB writes
  - Logs: 1 GB
  - SQL: 1 h compute, 100k requests, 730 GB-h storage
  - Object Store: 5k requests
  - LLM: 0
  - Containers: 0
- The first 5 sandboxes per site are exempt (CHANGE-3135).

---

## 9. Free developer site

- **Traditional dev site:** http://go.atlassian.com/cloud-dev. It redirects to `atlassian.com/try/cloud/signup?product=confluence…,jira-software…,jira-servicedesk…,jira-core…&developer=true`, which I checked on 2026-12-10.
  - The signup page (https://www.atlassian.com/ondemand/signup/form?developer=true) says "standard versions of Jira Software, Jira Service Management, and Confluence, which are free forever". Confluence 5 users, Jira Software 5 users, Service Collection 1 agent, 250 GB storage, "Advanced permissions". It says nothing about Rovo or Assets. Atlassian may delete these sites without notice.
  - **In practice, entrants report it behaves like a Free plan with no Rovo Chat** (section 2). This conflicts with "standard versions" on the signup page. **[UNVERIFIED]** which one is true.
- **Forge demo development site (recommended for Rovo):**
  - Commands: `npm i -g @forge/cli@latest && forge login && forge site provision`, then `forge deploy && forge install -d`.
  - Includes enterprise Jira, Confluence, JSM and **Rovo** with seeded data. Active 90 days. One per developer. Can fail when the pool is at capacity.
  - Sources: https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/ and CHANGE-3399.
- **Setup time: [UNVERIFIED]**. No official figure. Provisioning runs in the background; re-run `forge site provision` to check.
- **Assets on dev sites: [UNVERIFIED]**. Search snippets of pricing pages say Assets is included from JSM/Service Collection Standard upward (5k objects) and rolled out to Standard in 2026. Confirm in the site's app switcher.
- CLI prerequisites: Node 22.23.4+, 24.22.1+ or 26.12.1+ (CHANGE-3537), and a scoped API token for `forge login`. Source: https://developer.atlassian.com/platform/forge/getting-started/

---

## 10. Warehouse, operations and service workflows

### JSM Assets (CMDB) from Forge
- **Scopes:** `read|write|delete:cmdb-object:jira`, `…cmdb-schema…`, `…cmdb-type…`, `…cmdb-attribute…`, `read:cmdb-icon:jira`, `import:import-configuration:cmdb`. Run `forge lint --fix` to add them.
- **Known Forge bug:** Assets 3xx redirects are not followed. Use `redirect:'manual'` and re-request the `Location` path.
- Sources: https://developer.atlassian.com/cloud/assets/assets-rest-api-guide/scopes-for-oauth-2-3LO-and-forge-apps/ and https://developer.atlassian.com/platform/forge/manifest-reference/scopes-product-jsm/
- **Workspace lookup:** `GET /rest/servicedeskapi/assets/workspace`, then the Assets REST API at `/jsm/assets/workspace/{id}/v1/...` (AQL, object create and so on). Source: https://developer.atlassian.com/cloud/assets/
- **Open limitation (as of 2026-09-22):** **calling the Assets REST API `asApp()` without a user context returns 401**. That covers scheduled triggers, web triggers and post-functions. Atlassian staff (ibuchanan) said "the scopes themselves do work" for user context and pointed to **ECO-1808** (https://jira.atlassian.com/browse/ECO-1808). Source: https://community.developer.atlassian.com/t/forge-apps-cannot-authenticate-to-the-assets-rest-api-cmdb-scopes-return-401-even-after-forge-install-upgrade/100939 (2026-05-27, last reply 2026-09-22).
  - **Design implication:** do Assets reads and writes `asUser()` from UI or Rovo actions. Do not put them in background jobs.
- **Assets import type** (`jiraServiceManagement:assetsImportType`): an import config modal plus `startImport`, `stopImport`, `importStatus` and `onDeleteImport` functions, which use the Imports REST API. There is a template `forge create --template jira-service-management-assets-import-type-ui-kit`. There is also a tutorial on queueing imports with the Async events API. Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-service-management-assets-import-type/, https://developer.atlassian.com/platform/forge/assets-import-app/, https://developer.atlassian.com/platform/forge/queue-events-with-async-events-api-to-import-assets/
- TWG has a `read:graph:assets-object:atlassian` scope (section 5). **[UNVERIFIED]** that it is usable for Assets queries.

### Jira Automation from Forge
- **`automation:actionProvider` with `action`** adds custom actions to Automation rules. It provides a config form (`config.resource`), typed `inputs`, and `outputs` usable by later steps. The same `action` module is shared with Rovo.
  - Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/automation-action/, https://developer.atlassian.com/platform/forge/building-automations/, tutorial https://developer.atlassian.com/platform/forge/build-a-jira-automation-action/
- **Rovo agents can be steps in Automation rules** (rovo-agent doc, section 2).
- Forge `trigger` handles product events. Since 2026-06-08 it supports entity property filtering and payload enrichment (CHANGE-3274).
- Jira workflow validator, condition and post function modules are Preview.

### Forms
- **Forms REST API:** from Forge, call `api.asUser().requestJira(route\`/forms/...\`)`, for example `/forms/issue/{key}/form/{id}`. Scopes must be declared; I did not open the scope list. Covers forms index, answers, XLSX/PDF export, submit and reopen. Works on JSM, Jira Software, and Jira Work Management (advanced forms only). Source: https://developer.atlassian.com/cloud/forms/rest/intro/ (retrieved 2026-12-10).
- **[UNVERIFIED]** I found no Forge UI module that renders inside a form.

### Other ops-relevant items
- **Display and access:**
  - JSM portal modules support display conditions (GA 2026-03-30).
  - `asUser()` works for JSM customer accounts (CHANGE-3278), and offline impersonation for portal-only users (CHANGE-3360).
  - UI modifications work in JSM agent view (Preview, CHANGE-3394).
- **Data and UI building blocks:**
  - `jira:globalPage` allows anonymous and unlicensed users (2026-11-20), which suits floor staff without Jira licences.
  - The new Jira dashboards `dashboards:widget` module (GA) suits an ops KPI view.
  - Object Store (GA) holds photos and documents up to 1 GB.
  - Forge Realtime (GA) gives live updates.
- The Rovo MCP Server exposes JSM ops alerts, on-call and team tools (section 4), but no Assets tools are listed there. **[UNVERIFIED]** whether `discover` surfaces Assets tools.

---

## Open questions to settle by hand
1. Devpost rules: judging criteria, submission requirements, whether a Runs on Atlassian bonus exists. https://codegeist2026.devpost.com/rules
2. Does `forge site provision` work for this account now, how long does it take, and does the demo site include Assets with sample data?
3. Does TWG `requestTeamworkGraph` return data on the demo site, and is `assets-object` queryable?
4. Forge LLM cost in the dev environment. Confirm the developer space has billing set up.
