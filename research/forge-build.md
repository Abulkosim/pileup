# Pileup: Forge build recipe

Researched 2026-12-10. Sources: developer.atlassian.com pages fetched that day, the first page of the Forge changelog, and npm packages read with `npm pack`:
`@forge/cli@16.1.0`, `@forge/manifest@13.10.0` (bundled with CLI 16.1.0), `@forge/manifest@13.11.0-next.4`, `@forge/llm@1.1.1`, `@forge/sql@4.0.12`, `@forge/events@3.0.12`, `@forge/api@8.6.0`, `@forge/bridge@7.5.0`, `@forge/resolver@2.0.2`.

Abbreviation: `D` = `https://developer.atlassian.com/platform/forge`.

How the manifest was checked: the full manifest in section 0 passes the JSON schema shipped in `@forge/manifest@13.10.0` (`out/schema/manifest-schema.json`), checked with ajv. That catches wrong module keys, wrong property names and missing required fields. It does not run `forge lint`: lint needs a login, and I had none. It also does not catch a resource key that is referenced but never declared, or a missing `SKILL.md`. Anything marked **UNVERIFIED** I could not confirm from a primary source.

---

## 0. The whole manifest (schema-validated)

Every module key and property below is taken from its doc page in section 1, and the file passes the `@forge/manifest@13.10.0` schema. Function and resource keys are 23 characters or fewer (`D/manifest-reference/modules/function/`, `D/manifest-reference/resources/`).

```yaml
# Sources: D/manifest-reference/ (app, runtime), D/manifest-reference/permissions/,
# D/manifest-reference/resources/, and the module pages cited in section 1.
app:
  id: ari:cloud:ecosystem::app/<uuid from forge register>
  runtime:
    name: nodejs24.x          # nodejs26.x is "recommended" in the docs but needs CLI >= 16.1.0
  # app.rovo is deliberately absent: see section 6.6

permissions:
  scopes:
    - read:jira-work            # issue events, GET issue, GET transitions
    - write:jira-work           # POST issueLink, POST transitions
    - read:jira-user            # GET /rest/api/3/user (locale)
    - read:servicedesk-request  # GET servicedeskapi request + comments
    - write:servicedesk-request # POST servicedeskapi comment
  content:
    styles:
      - unsafe-inline           # only if the React build injects <style> tags; see 7.5

resources:
  - key: ui
    path: frontend/dist
  - key: agent-prompt
    path: rovo                  # rovo/prompt.md

modules:
  jiraServiceManagement:queuePage:
    - key: pileup-queue
      title: Pileup
      icon: resource:ui;pileup.svg
      resource: ui
      resolver:
        function: resolver
      layout: native

  jira:issueContext:
    - key: pileup-request-panel
      title: Pileup
      label: Pileup
      resource: ui
      resolver:
        function: resolver
      displayConditions:
        projectType: service_desk

  jiraServiceManagement:portalRequestViewAction:
    - key: pileup-portal-status
      title: Is your order moving?
      icon: resource:ui;pileup.svg   # docs call this field a URL; resource form UNVERIFIED for this module
      resource: ui
      resolver:
        function: resolver
      viewportSize: medium
      unlicensedAccess:
        - customer

  trigger:
    - key: pileup-issue-events
      function: on-issue-event
      events:
        - avi:jira:created:issue
        - avi:jira:updated:issue
        - avi:jira:commented:issue
      filter:
        ignoreSelf: true
    - key: pileup-lifecycle
      function: enqueue-migrate
      events:
        - avi:forge:installed:app
        - avi:forge:upgraded:app

  consumer:
    - key: pileup-llm-consumer
      queue: pileup-llm
      function: llm-worker
    - key: pileup-migrate-consumer
      queue: pileup-migrate
      function: migrate

  scheduledTrigger:
    - key: pileup-sweep
      function: sweep
      interval: fiveMinute

  sql:
    - key: pileup-db
      engine: mysql

  llm:
    - key: pileup-llm
      model:
        - claude

  action:
    - key: list-piles
      name: List piles
      function: act-list-piles
      actionVerb: GET
      description: List the open piles (clusters of JSM requests with the same root cause) in a service project.
      inputs:
        projectKey:
          title: Project key
          type: string
          required: false
          description: Key of the JSM project. Leave empty to use the current request's project.
    - key: explain-pile
      name: Explain pile membership
      function: act-explain-pile
      actionVerb: GET
      description: Explain why a request was placed in its pile, citing the shared signature.
      inputs:
        requestKey:
          title: Request key
          type: string
          required: true
          description: Key of the JSM request, for example SUP-123.
    - key: draft-update
      name: Draft pile update
      function: act-draft-update
      actionVerb: GET
      description: Draft one public update for every requester in a pile, in each requester's language. Does not post anything.
      inputs:
        pileId:
          title: Pile ID
          type: string
          required: true
          description: ID of the pile returned by list-piles.
    - key: propose-fold
      name: Propose fold
      function: act-propose-fold
      actionVerb: CREATE
      description: Record a proposal to fold a request into a pile and link it to the parent incident. An agent must approve it in Pileup.
      inputs:
        requestKey:
          title: Request key
          type: string
          required: true
          description: Key of the request to fold.
        pileId:
          title: Pile ID
          type: string
          required: true
          description: ID of the target pile.

  rovo:agent:
    - key: pileup-agent
      name: Pileup
      description: Finds JSM requests that share one root cause and helps agents answer them as one pile.
      prompt: resource:agent-prompt;prompt.md
      conversationStarters:
        - Which piles are open right now?
        - Why is this request in a pile?
      actions:
        - list-piles
        - explain-pile
        - draft-update
        - propose-fold
      skills:
        - pileup-triage

  rovo:skill:
    - key: pileup-triage
      source:
        dir: skills/pileup-triage
      dependencies:
        tools:
          - list-piles
          - explain-pile
          - draft-update
          - propose-fold

  rovo:mcp:
    - key: pileup-mcp
      name: Pileup
      tools:
        - list-piles
        - explain-pile
        - draft-update
        - propose-fold

  function:
    - key: resolver
      handler: index.resolver
    - key: on-issue-event
      handler: events.onIssueEvent
    - key: enqueue-migrate
      handler: migrate.enqueue
    - key: migrate
      handler: migrate.run
      timeoutSeconds: 900
    - key: llm-worker
      handler: worker.handler
      timeoutSeconds: 900
    - key: sweep
      handler: sweep.run
      timeoutSeconds: 240
    - key: act-list-piles
      handler: rovo.listPiles
    - key: act-explain-pile
      handler: rovo.explainPile
    - key: act-draft-update
      handler: rovo.draftUpdate
    - key: act-propose-fold
      handler: rovo.proposeFold
```

Layout this implies: `src/index.ts`, `src/events.ts`, `src/migrate.ts`, `src/worker.ts`, `src/sweep.ts`, `src/rovo.ts` (handlers are `file.function`, files in `src/`, per `D/manifest-reference/modules/function/` and `D/runtime-reference/async-events-api/`); `frontend/dist/index.html` + `frontend/dist/pileup.svg`; `rovo/prompt.md`; `skills/pileup-triage/SKILL.md`.

---

## 1. Modules: keys, required fields, wiring, scopes

### 1.1 Queue page: `jiraServiceManagement:queuePage` (confirmed current)
Source: `D/manifest-reference/modules/jira-service-management-queue-page/` (no "last updated" shown; listed on the JSM index, updated 2026-01-13).
- The page appears under **Apps** in the left navigation of Queues. URL: `/jira/servicedesk/projects/{projectKey}/queues/apps/{appId}/{envId}`.
- Required: `key`, `title`, plus `resource` for Custom UI. Optional: `resolver: { function }`, `icon` (relative path from a declared resource, or an absolute URL), `layout`.
- `layout` values for Custom UI: `native` (default), `blank`, or `basic` (deprecated).
- Extension context: `project.id`, `project.key`, `location`.
- No customer, unlicensed or anonymous access.
- Do not copy the tutorial manifest at `D/build-a-custom-ui-app-in-jira-service-management/`: it misspells the key as `jiraServiceMangement:queuePage`.
- Schema (`@forge/manifest@13.10.0`) for the resource variant: required `title`, `resource`, `key`; allowed `title`, `icon`, `layout` (enum `native|basic|blank`), `resolver`, `resource`, `render`, `key`.

### 1.2 Request-detail panel in the agent view
There is no JSM-specific agent-view request panel. The JSM module index (`D/manifest-reference/modules/index-jsm/`) lists only portal modules, the organization panel, the queue page, assets import and UI modifications. `customerServiceManagement:requestDetail` is a different product: it runs on Customer Service Management support sites, and JSM-only users never see it (`D/manifest-reference/modules/customer-service-management-request-detail/`). Use one of the two Jira issue-view modules. Both say "This module can be used in Jira and Jira Service Management. It works in the new issue view."
- `jira:issueContext` (`D/manifest-reference/modules/jira-issue-context/`): a collapsible panel on the right side. Required: `key`, `title`, `label`, `resource`. Optional: `icon` (absolute URL), `status`, `displayConditions`, `dynamicProperties`. **Recommended**, because it is visible without the agent clicking anything.
- `jira:issuePanel` (`D/manifest-reference/modules/jira-issue-panel/`): content above Activity, but only after someone clicks the panel's button. Required: `key`, `title`, `icon`, `resource`. Only users who can edit the issue see the button.
- To limit either module to JSM projects, use `displayConditions: { projectType: service_desk }`. Allowed values are `business`, `software`, `product_discovery`, `service_desk`, `customer_service`, `ops` (`D/manifest-reference/display-conditions/jira/`).
- Extension context: `issue.id`, `issue.key`, `issue.type`, `issue.typeId`, `project.id`, `project.key`, `project.type`.

### 1.3 Portal action: `jiraServiceManagement:portalRequestViewAction` (confirmed current)
Source: `D/manifest-reference/modules/jira-service-management-portal-request-view-action/` (updated 2026-10-09).
- Adds an item to the request-view sidebar of the customer portal and opens a modal.
- Required per docs: `key`, `title`, `icon` (the docs say "The URL of the icon"), plus `resource` for Custom UI. Optional: `resolver`, `viewportSize` (`small|medium|large|xlarge`), `unlicensedAccess` (`unlicensed`, `customer`; no anonymous), `displayConditions`.
- Extension context: `portal.id`, `request.key`, `request.typeId`, `location`.
- The schema also accepts `pages: [view_request | csm_view_request]`. It doesn't list `icon` or `unlicensedAccess` but doesn't forbid them either (no `additionalProperties: false`). The draft manifest with both still validates.
- Other portal modules, all in the JSM index above: `portalRequestDetail` (below Activity), `portalRequestDetailPanel` (right sidebar), `portalHeader`, `portalSubheader`, `portalFooter`, `portalProfilePanel`, `portalUserMenuAction`, `portalRequestCreatePropertyPanel`.
- **Distribution gate:** with the distribution status at "Not sharing", JSM portal-only customers cannot use the app. "To allow unlicensed users (including Jira Service Management portal-only customers) to access your app, you must set the distribution status to Sharing within organization or Sharing" (`D/access-to-forge-apps-for-unlicensed-users/`). Judges' customer accounts are outside our org, so the status must be **Sharing** (`D/distribute-your-apps/`).
- Calls from the resolver: "Only JSM customer users can make `asUser()` API calls", and `asApp()` is allowed. Never return data the customer shouldn't see (`D/access-to-forge-apps-for-unlicensed-users/`).

### 1.4 Trigger: `trigger`
Source: `D/manifest-reference/modules/trigger/` (updated 2026-10-09).
- Required: `key`, `events`, and `function` (or `endpoint`). Optional: `filter` (`appIsLicensed`, `ignoreSelf`, `expression`, `onError`) and `payload.include.propertyPaths`.
- Handler signature: `(event, context)`.
- Events can take **up to 3 minutes** to arrive. Design the UI around that.
- With `ignoreSelf: true`, the comments, links and transitions the app writes itself don't re-trigger it.
- Expression filters use a subset of Jira expressions, `event` is a Map, and the expression must return Boolean. Limits: 10,000 characters and 50,000 steps (`D/events-reference/product_events/`). The doc example uses `issueType` while the payload type uses `issuetype`. Test the case in the Expressions playground before relying on it.

### 1.5 Async consumer: `consumer`
Source: `D/manifest-reference/modules/consumer/` (updated 2026-04-03) and `D/runtime-reference/async-events-api/` (updated 2026-09-01). Details are in section 4.
- Required: `key`, `queue`, `function`. In `@forge/events` v2 and later, `function` replaced `resolver`. `crossVersion` was "temporary, removed after 21 November 2025". Don't use it.

### 1.6 Scheduled trigger: `scheduledTrigger`
Source: `D/manifest-reference/modules/scheduled-trigger/` (updated 2026-06-17) and `D/limits-scheduled-trigger/`.
- Required: `key`, `function`, `interval` (`fiveMinute|hour|day|week`). Optional: `filter.appIsLicensed`.
- **One `fiveMinute` trigger per app**, five scheduled triggers in total.
- Default timeout is 55 s; `timeoutSeconds` on the function allows 1 to 900.
- Invocations are spread across the interval per installation. Expect occasional duplicates. Errors are not retried.
- Changing any scheduled trigger recreates them all. Triggers start about 5 minutes after deploy.

### 1.7 SQL: `sql`
Source: `D/manifest-reference/modules/sql/`.
- Required: `key`, `engine: mysql`. Only one per app. Adding it triggers a major version.
- The SQL docs list no scope. The SQL tutorial manifest has none (`D/storage-reference/sql-tutorial/`).

### 1.8 LLM: `llm`
Source: `D/manifest-reference/modules/llm/` (updated 2026-07-23).
- Required: `key`, `model` (an array; only `claude` today). One per app. Adding it, or a new model family, triggers a major version.
- Schema extra: optional `modelDisplayNames`.
- No OAuth scope is documented. The LLM API reference says the app keeps Runs on Atlassian eligibility (`D/runtime-reference/forge-llms-api-reference/`).

### 1.9 Rovo: `rovo:agent`, `action`, `rovo:skill`, `rovo:mcp`
See section 6.

### 1.10 REST calls and their scopes
Classic scopes are recommended by each REST page. Granular scopes are listed for reference.

| Call | Endpoint | Classic scope | Granular | Source |
|---|---|---|---|---|
| Read request | `GET /rest/servicedeskapi/request/{issueIdOrKey}` | `read:servicedesk-request` | `read:request:jira-service-management`, `read:user:jira` | `https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/` |
| Read comments | `GET /rest/servicedeskapi/request/{key}/comment?public=&internal=` | `read:servicedesk-request` | `read:request.comment:jira-service-management`, `read:user:jira` | same |
| Public comment | `POST /rest/servicedeskapi/request/{key}/comment` body `{ "body": "...", "public": true }` | `write:servicedesk-request` | `read:request.comment:…`, `write:request.comment:jira-service-management`, `read:user:jira` | same |
| Link to parent incident | `POST /rest/api/3/issueLink` body `{ inwardIssue:{key}, outwardIssue:{key}, type:{name} }` | `write:jira-work` | `write:comment:jira`, `write:issue:jira`, `write:issue-link:jira` | `https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-links/` |
| List transitions | `GET /rest/api/3/issue/{key}/transitions` | `read:jira-work` | `read:issue.transition:jira`, `read:status:jira`, `read:field-configuration:jira` | `https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/` |
| Transition | `POST /rest/api/3/issue/{key}/transitions` body `{ "transition": { "id": "5" } }` | `write:jira-work` | `write:issue:jira`, `write:issue.property:jira` | same |
| Requester locale | `GET /rest/api/3/user?accountId=` (response has `locale`) | `read:jira-user` | `read:application-role:jira`, `read:group:jira`, `read:user:jira`, `read:avatar:jira` | `https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-users/` |
| Issue events | `avi:jira:created/updated:issue`, `avi:jira:commented:issue` | `read:jira-work` | n/a | `D/events-reference/jira/` |

Notes:
- "Create request comment": "Customers can set comments to public visibility only." When called `asApp()`, the app user is the author.
- "Get user": "Privacy controls are applied to the response based on the user's preferences." Whether `locale` comes back for portal-only customer accounts is **UNVERIFIED**.
- The JSM `requestLanguage` query parameter only translates response text such as status names. It doesn't tell you the requester's language (`https://developer.atlassian.com/cloud/jira/service-desk/rest/intro/#request-language`).
- In the portal action, `view.getContext()` returns `locale` and `timezone` for the viewing user, the customer (`D/apis-reference/ui-api-bridge/view/`, `@forge/bridge` `FullContext`). Store it in `tickets.locale` when the customer opens the modal.
- Issue linking must be enabled on the site, or `POST /issueLink` fails.

Backend call pattern (source: `D/apis-reference/fetch-api-product.requestjira/`):

```ts
// D/apis-reference/fetch-api-product.requestjira/  (route is mandatory)
import api, { route } from '@forge/api';

export async function postPublicComment(key: string, body: string) {
  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${key}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body, public: true }),            // api-group-request "Create request comment"
  });
  if (!res.ok) throw new Error(`comment ${res.status} ${await res.text()}`);
  return res.json();
}

export async function linkToIncident(childKey: string, incidentKey: string, linkTypeName: string) {
  // api-group-issue-links "Create issue link". Link type names are site-specific: read GET /rest/api/3/issueLinkType first.
  return api.asApp().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ inwardIssue: { key: childKey }, outwardIssue: { key: incidentKey }, type: { name: linkTypeName } }),
  });
}

export async function transition(key: string, transitionId: string) {
  // api-group-issues "Transition issue": 204 on success
  return api.asApp().requestJira(route`/rest/api/3/issue/${key}/transitions`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ transition: { id: transitionId } }),
  });
}

export async function userLocale(accountId: string) {
  const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`, { headers: { Accept: 'application/json' } });
  return res.ok ? ((await res.json()).locale as string | undefined) : undefined; // may be hidden by privacy controls
}
```

---

## 2. Events for a new customer request, and customer vs agent comments

Source: `D/events-reference/jira/` (updated 2026-11-13) and `D/events-reference/jira-service-management/` (updated 2026-09-07).

- **The JSM event family has no "request created" event.** It covers request type, request type group and service desk entities only: `avi:jsm-entity:{created|updated|deleted}:{request-type|request-type-group|service-desk}`.
- A customer request is a Jira issue, so it fires `avi:jira:created:issue`, with `read:jira-work`. **UNVERIFIED by test:** I found no doc that names the portal as a source of this event. It is inferred from "sent when an issue is created". Prove it on the demo site on day 1.
- Later edits fire `avi:jira:updated:issue` (it carries `changelog`, `associatedStatuses`, and `jiraEventTypeName` such as `issue_resolved`). Comments fire `avi:jira:commented:issue` on create and on edit.
- Common fields: `timestamp`, `webhookTraceValue?`.
- `avi:jira:created:issue` payload: `eventType`, `selfGenerated`, `issue {id, key, fields{summary, issuetype, creator, created, project, reporter, assignee, updated, status, priority, parent}}`, `atlassianId?`, `associatedUsers?`, `customFields?` with `customFieldsStatus` (`INCLUDED|OMITTED`; included only up to 25 KB), `skippedCustomFieldIds?`, `clonedFrom?`.
- **The description is not in the issue payload.** Read it with `GET /rest/servicedeskapi/request/{key}` or `GET /rest/api/3/issue/{key}`.
- `User` in payloads: `{ accountId, accountType: 'atlassian' | 'app' | 'customer' }`.
- The `Comment` type in `avi:jira:commented:issue` is `{ id, author?: User, body, updateAuthor?: User, created, updated, jsdPublic: boolean, visibility? }`.

How to tell customer from agent:
- `comment.jsdPublic === false` means an internal note. Only agents write those.
- `comment.author.accountType === 'customer'` means a portal-only customer account.
- Customers can also have full Atlassian accounts (`'atlassian'`). The reliable test for "the requester spoke" is `comment.author.accountId === issue.fields.reporter.accountId`, or the author is in the request participants (`GET /rest/servicedeskapi/request/{key}/participant`). This is my rule, not a doc rule.
- The JSM REST comment object has the same split as `public: boolean`.

```ts
// Payload fields: D/events-reference/jira/ (Issue, Comment, User type reference)
import { Queue } from '@forge/events';
const llmQueue = new Queue({ key: 'pileup-llm' });       // D/runtime-reference/async-events-api/

export async function onIssueEvent(event: any, context: any) {
  // projectTypeKey appears in the payload example; 'service_desk' is the documented project type value
  // (D/manifest-reference/display-conditions/jira/). Path in payload: UNVERIFIED for JSM issues.
  if (event.issue?.fields?.project?.projectTypeKey !== 'service_desk') return;

  if (event.eventType === 'avi:jira:commented:issue') {
    const c = event.comment;
    const internal = c.jsdPublic === false;
    const byRequester = c.author?.accountId === event.issue.fields.reporter?.accountId
      || c.author?.accountType === 'customer';
    if (internal || !byRequester) return;                     // only requester replies matter
  }
  // Trigger runtime is short: only enqueue. LLM work happens in the consumer.
  await llmQueue.push({
    body: { issueKey: event.issue.key, eventType: event.eventType },
    concurrency: { key: 'llm', limit: 2 },
  });
}
```

Restricted comments (group or role visibility) are not delivered unless you add `read:restricted-comment-event:jira`. Admin approval is needed for `read:restricted-comment:jira` (`D/events-reference/jira/`). JSM internal notes use `jsdPublic` rather than restriction, so the base scope is enough. That last point is my reading, **UNVERIFIED**.

---

## 3. Forge SQL

Sources: `D/storage-reference/sql/` (updated 2026-11-25), `D/storage-reference/sql-api/`, `D/storage-reference/sql-api-schema/`, `D/storage-reference/sql-query-policy/`, `D/storage-reference/sql-handling-errors/`, `D/limits-sql/`, and the `@forge/sql@4.0.12` .d.ts files.

### Setup
- Add the `sql` module (section 1.7) and run `npm install @forge/sql`.
- The engine is TiDB, which is MySQL-compatible. Write ANSI SQL. There is one database per installation.

### Migrations
- `migrationRunner.enqueue(name, ddl).run()`. Forge tracks which named operations have run on each install.
- Orchestrate through an async consumer with `timeoutSeconds: 900`, pushed from `avi:forge:installed:app` and `avi:forge:upgraded:app`.
- `upgraded:app` fires **only on major versions**. Also call `migrationRunner.run()` from the 5-minute sweep so minor releases get their DDL. It is idempotent.
- Wrap `run()` in a 60 s retry loop: the DDL limit is 25 per minute.

Package facts (from `@forge/sql@4.0.12` `out/index.d.ts`):
- Exports `sql`, `migrationRunner`, `errorCodes`, `ForgeError`, `ForgeSQLAPIError`; the default export is `sql`.
- `D/storage-reference/sql-api-schema/` once writes `import migrationRunner from '@forge/sql'`, which is wrong: the default export is `sql`. Use the named import.
- `MigrationRunner` has `enqueue`, `getEnqueued`, `list`, `run(): Promise<string[]>`, `initialize`.
- `errorCodes` in 4.0.12: `UNKNOWN_ERROR`, `SQL_EXECUTION_ERROR`, `INVALID_SQL_QUERY`, `QUERY_TIMED_OUT`, `APP_NOT_ENABLED`. The docs' `SQL_POLICY_VIOLATION` is **missing from the package constant**, so compare `error.code === 'SQL_POLICY_VIOLATION'` as a string.

```ts
// D/storage-reference/sql-api-schema/ (async-consumer orchestration, retry loop)
import { migrationRunner } from '@forge/sql';
import { Queue } from '@forge/events';

const DDL = [
  ['v001_tickets', `CREATE TABLE IF NOT EXISTS tickets (
     issue_key VARCHAR(32) PRIMARY KEY, project_key VARCHAR(32) NOT NULL,
     reporter_id VARCHAR(128), locale VARCHAR(16), status VARCHAR(64),
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)`],
  ['v002_signatures', `CREATE TABLE IF NOT EXISTS signatures (
     issue_key VARCHAR(32) PRIMARY KEY, sig JSON NOT NULL, model VARCHAR(64),
     input_tokens INT, output_tokens INT, extracted_at DATETIME NOT NULL)`],
  ['v003_clusters', `CREATE TABLE IF NOT EXISTS clusters (
     id VARCHAR(36) PRIMARY KEY, project_key VARCHAR(32) NOT NULL, label VARCHAR(255),
     incident_key VARCHAR(32), state VARCHAR(16) NOT NULL, updated_at DATETIME NOT NULL)`],
  ['v004_decisions', `CREATE TABLE IF NOT EXISTS decisions (
     id VARCHAR(36) PRIMARY KEY, issue_key VARCHAR(32) NOT NULL, cluster_id VARCHAR(36),
     kind VARCHAR(32) NOT NULL, actor_id VARCHAR(128), created_at DATETIME NOT NULL)`],
  ['v005_proposals', `CREATE TABLE IF NOT EXISTS proposals (
     id VARCHAR(36) PRIMARY KEY, issue_key VARCHAR(32) NOT NULL, cluster_id VARCHAR(36) NOT NULL,
     reason TEXT, state VARCHAR(16) NOT NULL, created_at DATETIME NOT NULL)`],
  ['v006_idx_tickets_project', `CREATE INDEX IF NOT EXISTS idx_tickets_project ON tickets (project_key, updated_at)`],
] as const;

for (const [name, stmt] of DDL) migrationRunner.enqueue(name, stmt);

const migrateQueue = new Queue({ key: 'pileup-migrate' });
export const enqueue = async () => { await migrateQueue.push({ body: {} }); };   // the body wrapper is required in v2+

export const run = async () => {
  const deadline = Date.now() + 60_000;
  let last: unknown;
  while (Date.now() < deadline) {
    try { console.log('migrated', await migrationRunner.run()); return; }
    catch (e) { last = e; await new Promise(r => setTimeout(r, 2000)); }
  }
  throw last;                                   // the async events API retries within its retention window
};
```

The table design is mine. The docs advise against `AUTO_INCREMENT` and suggest UUIDs, `BINARY(16)` or `AUTO_RANDOM`. Foreign keys are not supported. One statement per call. `JSON`/`TEXT` columns are hidden in the console table viewer.

### Query API

```ts
// D/storage-reference/sql-api/  +  D/storage-reference/sql-handling-errors/
import { sql } from '@forge/sql';

type Pile = { id: string; label: string; n: number };
const { rows } = await sql
  .prepare<Pile>(`SELECT c.id, c.label, COUNT(*) AS n FROM clusters c
                  JOIN decisions d ON d.cluster_id = c.id
                  WHERE c.project_key = ? AND c.state = 'open' GROUP BY c.id, c.label`)
  .bindParams(projectKey)
  .execute();
// Values come back JSON-decoded: dates as strings, BIGINT beyond 2^53 is unsafe.

try { /* ... */ } catch (e: any) {
  if (e.code === 'SQL_POLICY_VIOLATION') console.warn(e.message, e.suggestion);
  else throw e;
}
```

### Limits
From `D/limits-sql/`, updated 2025-12-01 and repeated on the 2026-11-25 overview.

| Limit | Value |
|---|---|
| Stored data | 1 GiB prod, 256 MiB staging, **128 MiB development** |
| Tables | 200 |
| DML | 150 per second |
| DDL | 25 per minute |
| Row size | 6 MiB |
| Query time | 62.5 s per minute across invocations |
| Memory per query | 16 MiB |
| Request | 1 MiB |
| Response | 4 MiB |
| Per-connection timeout | SELECT 5 s, DML 10 s, DDL 20 s |

`QUERY_TIMED_OUT` is described as "more than 2 seconds", which contradicts the 5 s/10 s table. Design for 2 s.

Query policy:
- No `SET` except `@var` assignments.
- No SQL-level `PREPARE`, no `USE`, no cross-schema names.
- `SHOW` is limited to TABLES/COLUMNS/INDEXES.
- Only listed optimizer hints.
- `SLEEP`, `BENCHMARK` and `SHA2` trigger an audit.

---

## 4. Async events

Source: `D/runtime-reference/async-events-api/` (updated 2026-09-01), `D/limits-async-events/`, `D/limits-invocation/`, and `@forge/events@3.0.12`.

- **Push:**
  - Call `queue.push(PushEvent | PushEvent[])` with `PushEvent = { body: object, delayInSeconds?: <=900, concurrency?: { key, limit } }`. It returns `{ jobId }`.
  - Data must sit in `body`. A bare object throws `Event body must be an object.`
  - Limits: 50 events and 200 KB per push, and 500 events per minute per installation.
  - **For consumers with `timeoutSeconds` > 55, each event is capped at 100 KB.**
  - The cyclic push chain is limited to 1000.
- **Consumer:** a plain exported function `(event: AsyncEvent, context)`. Data is in `event.body`; `event.payload` is undefined. Other fields: `jobId`, `eventId`, `queueName`, `retryContext?`.
- **Timeout:** the default is 55 s. Set `timeoutSeconds` on the function, maximum **900 s**. If a function serves several modules, the lowest value wins.
- **Single outbound request timeout (async events): 180 s.**
- **Delivery:** at least once, within a 24 h retention window, which can extend to 96 h for platform errors.
- **Retries:**
  - Automatic, with exponential backoff up to about 15 minutes, on app errors (throw, timeout, OOM, network, permissions, limits) and platform errors.
  - On a retry, `event.retryContext = { retryCount, retryReason, retryData, retentionWindow? }`. Check it exists before reading it.
  - To ask for a retry yourself, return `new InvocationError({ retryAfter: <=900, retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST | FUNCTION_UPSTREAM_RATE_LIMITED, retryData?: <=4KB })`.
- **Cancel:** `queue.getJob(jobId).cancel()`.
- **Package:** `@forge/events` is 3.0.12 on npm. 3.0.0's only major change is "Adds support for TypeScript 5". The v2 API (body wrapper, `function` consumer) is unchanged.

```ts
// D/runtime-reference/async-events-api/  (consumer + retry request)
import { AsyncEvent, InvocationError, InvocationErrorCode } from '@forge/events';
import { extractSignature } from './llm';

type Body = { issueKey: string; eventType: string };

export async function handler(event: AsyncEvent<Body>, context: { installContext: string }) {
  const { issueKey } = event.body;
  try {
    await extractSignature(issueKey);            // LLM + SQL writes (section 5)
  } catch (e: any) {
    if (e?.status === 429) {
      return new InvocationError({ retryAfter: 60, retryReason: InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED });
    }
    throw e;                                     // automatic retry with backoff
  }
}
```

Other runtime limits from `D/limits-invocation/` (updated 2026-09-01):
- 25 s for user-led and UI invocations.
- 55 s for web trigger, `action` and `rovo:agentConnector`.
- 900 s for functions referenced **only** by consumer or scheduled-trigger modules.
- Memory 512 MB default, up to 1024 MB.
- Front-end `invoke`: request 500 KB, response 5 MB.
- Egress: 100 requests per runtime minute. `requestJira` doesn't count.
- 1,200 invocations per user per minute; 7,000 per minute or 300 per second per install.

---

## 5. Forge LLM

Sources:
- `D/runtime-reference/forge-llms-api/` (2026-07-23)
- `D/runtime-reference/forge-llms-api-reference/` (2026-11-17)
- `D/runtime-reference/forge-llms-models/` (2026-11-23)
- `D/runtime-reference/forge-llms-api-pricing/` (2026-11-17)
- `D/limits-llm/` (2026-09-30)
- `@forge/llm@1.1.1`

### Manifest entry
`llm: [{ key, model: [claude] }]`. If the SDK is used without it, lint fails with exactly:
`Error: LLM package is used but 'llm' module is not defined in the manifest`.
No scope is needed. Adding the module creates a major version.

### Models
Pick a model per request. Active as of 2026-11-23:
- `claude-haiku-5-5`, `claude-haiku-4-5-20251001`
- `claude-sonnet-4-6`, `claude-sonnet-5`, `claude-sonnet-5-5`
- `claude-opus-4-6`, `claude-opus-4-7`, `claude-opus-4-8`, `claude-opus-5`, `claude-opus-5-5`

`claude-sonnet-4-5-20250929` is DEPRECATED.

`temperature` and `top_p` are **rejected** on opus-4-7, opus-4-8, opus-5, opus-5-5, sonnet-5, sonnet-5-5 and haiku-5-5. Never send both at once to any model.

### Limits per install
- 100 requests per minute and 500,000 tokens per minute.
- Inference time is 5 minutes, but only when called from an async consumer with a timeout of at least 5 minutes. Otherwise the function timeout applies: 55 s in an `action`, 25 s in a resolver.
- Context window: Haiku 200K in / 64K out; Sonnet and Opus 1M / 128K.

### Billing
- "No free usage allowance … All token usage is billed." It is "charged to the developer of the Forge app".
- Rates: Haiku 5.5 is 5 credits per 1M tokens in and out, which is $0.50 per 1M input and $2.50 per 1M output. Input credits cost $0.10 each, output credits $0.50 (pricing page).
- **Judges' sites are not billed; our Developer Space is.**
- Billing lives on the Developer Space. Add a payment method in Developer Console → space → Settings → Go to Billing Console → Payment methods (`D/developer-space/billing-for-developer-spaces/`).
- If the space goes over the free threshold with no payment method, there are 14 days of pre-dunning. After that, **all apps in the space are blocked for customers**.
- **The exact error returned when billing is not set up: UNVERIFIED.** No primary doc or package string contains it, and the SDK only relays the server's `{code, message}` (`out/utils/error-handling.js`). Log `err.status`, `err.code`, `err.message`, `err.traceId` on the first live call and record them.

### SDK error shape (from `@forge/llm@1.1.1`)
- `chat`, `stream` and `list` throw `ForgeLlmAPIError` with `status`, `statusText`, `code`, `message`, `traceId`.
- `code` comes from the JSON body, or the `forge-proxy-error` header, or falls back to `UNKNOWN_ERROR`.
- Client-side validation throws `PromptValidationError`.
- The docs' examples log `err.context?.responseText`. That property **does not exist** in 1.1.1.

### Extraction with forced tool choice

```ts
// Request/response schema and ToolChoice: D/runtime-reference/forge-llms-api-reference/
// Types confirmed in @forge/llm@1.1.1 out/interfaces/internal.d.ts (ToolCall.function.arguments: object)
import { chat } from '@forge/llm';

const SIGNATURE_TOOL = {
  type: 'function' as const,
  function: {
    name: 'record_signature',
    description: 'Record the structured signature of one customer request.',
    parameters: {
      type: 'object',
      properties: {
        carrier: { type: 'string' }, site: { type: 'string' }, client: { type: 'string' },
        orderIds: { type: 'array', items: { type: 'string' } },
        errorText: { type: 'string' }, language: { type: 'string', description: 'BCP 47 tag' },
      },
      required: ['orderIds', 'language'],
    },
  },
};

export async function extract(text: string) {
  const res = await chat({
    model: 'claude-haiku-5-5',           // no temperature/top_p for this model
    max_completion_tokens: 1024,
    messages: [
      { role: 'system', content: 'Extract the signature. Call record_signature exactly once.' },
      { role: 'user', content: text },
    ],
    tools: [SIGNATURE_TOOL],
    tool_choice: { type: 'function', function: { name: 'record_signature' } },
  });
  const call = res.choices[0]?.message.tool_calls?.[0];
  if (!call) throw new Error(`no tool call, finish_reason=${res.choices[0]?.finish_reason}`);
  return { sig: call.function.arguments as Record<string, unknown>, usage: res.usage };
}
```

`list()` returns the models with `status`, `class` and `pricing.{input,output}CreditsPerMillionTokens`. Use it at startup to fail early if a model has been retired.

---

## 6. Rovo

Sources:
- `D/manifest-reference/modules/rovo-agent/` (2026-10-02)
- `D/manifest-reference/modules/rovo-action/` (2026-08-03)
- `D/manifest-reference/modules/rovo-skill/` (2026-11-24, Preview)
- `D/manifest-reference/modules/rovo-mcp/` (2026-11-24, Preview)
- `D/manifest-reference/` (app.rovo, 2026-12-04)

### 6.1 `rovo:agent`
- Required: `key`, `name` (30 characters or fewer), `prompt` (inline, or `resource:<key>;<path>`, which needs CLI 10.6.0 or later).
- Optional: `description`, `icon`, `conversationStarters`, `actions` (action keys), `skills` (`rovo:skill` keys, Preview), `followUpPrompt`.
- An app-based agent sees only the site where the app is installed.
- To use it, open Chat → agent selector → Browse Agents → **Enable** (`D/build-a-hello-world-rovo-agent/`). The site must have Rovo activated.

### 6.2 `action`
- Required: `key`, `name`, `function` (or `endpoint`), `actionVerb` (`GET|CREATE|UPDATE|DELETE|TRIGGER`), `description`, `inputs`.
- Each input: `title`, `type` (`string|integer|number|boolean` only), `required`, `description`.
- Agents run from automation rules skip actions whose verb is not `GET`.
- The handler gets `(payload, context)`:
  - `payload` holds the inputs plus `payload.context` (for example `context.jira.issueKey`, `projectKey`, `cloudId`, `moduleKey`).
  - `context.principal` holds the user. The docs say: read `accountId` from `context`, never from inputs.
- Return a string or JSON; the agent turns it into prose.
- Limits:
  - "The Rovo Agent action module can only handle data up to 5 MB."
  - Runtime 55 s (`D/limits-invocation/`).
  - The schema in 13.10.0 also has `outputs` and `outputContext` on actions. Neither is documented, so don't use them.

```ts
// D/manifest-reference/modules/rovo-action/ ("Writing your action")
import { sql } from '@forge/sql';

export async function explainPile(payload: any, context: any) {
  const key = (payload.requestKey as string | undefined) ?? payload.context?.jira?.issueKey; // inputs can be hallucinated
  if (!key || !/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) return 'Give me a request key like SUP-123.';
  const { rows } = await sql.prepare<any>(
    `SELECT t.issue_key, c.label, s.sig FROM tickets t JOIN decisions d ON d.issue_key = t.issue_key
     JOIN clusters c ON c.id = d.cluster_id JOIN signatures s ON s.issue_key = t.issue_key
     WHERE t.issue_key = ? ORDER BY d.created_at DESC LIMIT 1`).bindParams(key).execute();
  return rows[0] ?? `${key} is not in a pile.`;
}
```

`draft-update` must finish in 55 s. Have the worker pre-compute drafts per pile, so the action only reads them from SQL. Or call Haiku with a small `max_completion_tokens`. This is my design choice, derived from the limits above.

### 6.3 `rovo:skill` (Preview)
- Required: `key`, `source.dir` (contains `SKILL.md`). Optional: `dependencies.tools` (action keys from the same app).
- `SKILL.md` needs YAML frontmatter:
  - `name`: 1–55 characters, lowercase and hyphens, and **must equal the directory name**.
  - `description`: 1–1024 characters; use at least 50.
  - Optional: `allowed-tools` (space-separated; must include every dependency), `compatibility`, `metadata`, `license`.
- Body: 500 lines or fewer. No executable scripts during Preview. The directory must be 100 MB or less.
- Skills add no scopes.
- The agent picks a skill from its description; users can't invoke one by name in Preview.

```markdown
<!-- skills/pileup-triage/SKILL.md   (format: D/manifest-reference/modules/rovo-skill/) -->
---
name: pileup-triage
description: Triage a JSM queue by piles. Use when an agent asks which requests share a root cause, why a request is grouped, or wants one update drafted for a whole pile.
allowed-tools: list-piles explain-pile draft-update propose-fold
---
# Pileup triage
1. Call `list-piles` for the project. Report piles by size, largest first.
2. When asked about one request, call `explain-pile` and quote the shared fields.
3. To answer a pile, call `draft-update`. Show the drafts; never claim they were posted.
4. Only call `propose-fold` after the user names both the request and the pile.
```

### 6.4 `rovo:mcp` (Preview)
- Required: `key`, `name` (30 characters or fewer), `tools` (action keys; each key under 64 characters, **at most 50 actions**). At most one `rovo:mcp` per app.
- The tools show up for custom agents in Rovo Studio.
- External MCP clients connect at `https://mcp.atlassian.com/forge/<appId uuid>`, but **only after a site or org admin turns it on per installation**: Atlassian Administration → Apps → Sites → site → Connected apps → app → tools. The client then does OAuth 2.1 consent.
- The hello-world and Jira-reader MCP tutorial manifests use only product scopes (`read:jira-work`). `read:chat:rovo` (listed at `D/manifest-reference/scopes-forge/` as "Enables actions from your Forge app to be used by agents created by customers") is **not** in those manifests. Whether `rovo:mcp` needs it is **UNVERIFIED**; the tutorials say no.

### 6.5 Count limits
- `rovo:mcp`: 50 tools. App: 150 modules (`D/limits-app-developer/`). Manifest file: 200 KB.
- **Per-agent action limit: UNVERIFIED.** No doc states one.

### 6.6 `app.rovo` metadata: required soon, rejected today
> Update 2026-12-22: `forge lint` in CLI 16.2.0 accepts `app.rovo` and warns without it, so manifest.yml now has it. The JSON schema in `@forge/manifest` 13.11.0 still lacks the field. A real deploy with it has not been tried yet.

- The docs say `app.rovo` (`tag` up to 8 characters, `description` up to 100, `keywords` up to 50 characters combined) is required when the app has `rovo:skill` or `rovo:mcp`. From **2027-01-05**, deploys without it are blocked, and skill names must be 55 characters or fewer.
- **But `@forge/manifest@13.10.0` (pinned by CLI 16.1.0, latest) and `13.11.0-next.4` do not have `rovo` in `AppSchema`, which sets `additionalProperties: false`.** Validating a manifest with `app.rovo` fails: `"/app" must NOT have additional properties (additionalProperty: "rovo")`. I ran this with ajv against the package's own schema.
- Ship without `app.rovo` now. Run `npm view @forge/manifest dist-tags` before 2027-01-05 and add it once a CLI release accepts it:
  ```yaml
  # D/manifest-reference/  "Rovo metadata"  (do NOT add until the CLI schema accepts it)
  app:
    rovo:
      tag: pileup
      description: Groups JSM requests that share a root cause into piles
      keywords: [triage, duplicates, incidents]
  ```
- Whether the server already enforces the field is **UNVERIFIED**.

---

## 7. Custom UI

### 7.1 Build
- Vite needs `base: './'` (`D/custom-ui/`, "Vue.js and Vite: Add `base: './'`"). Use relative asset paths.
- Assets must come from the resource directory: no external scripts or images, and no `fetch` from the frontend. Use `invoke`.
- The existing `frontend/vite.config.ts` already sets `base: './'` and `outDir: 'dist'`, so `resources[].path: frontend/dist` matches it.
- Resource limits (`D/limits-resource/`): 5,000 files and 100 MB per resource; HTML CSP 2 KB or less.
- `D/limits-app-developer/` says 10 resources per app. `D/limits-resource/` says 50. Use few.

One resource, three modules: route on `context.moduleKey`, which is in `FullContext` in `@forge/bridge@7.5.0` `out/types.d.ts`. This avoids the `entry` map. The `entry` map is documented for "Jira and Confluence modules"; for JSM modules it is **UNVERIFIED**.

```tsx
// D/apis-reference/ui-api-bridge/view/ (getContext, theme.enable: call before first render)
import { view } from '@forge/bridge';
import { createRoot } from 'react-dom/client';
import { QueuePage, RequestPanel, PortalConfirm } from './views';

view.theme.enable().then(async () => {
  const ctx = await view.getContext();
  const View = ctx.moduleKey === 'pileup-queue' ? QueuePage
    : ctx.moduleKey === 'pileup-request-panel' ? RequestPanel : PortalConfirm;
  createRoot(document.getElementById('root')!).render(<View ctx={ctx} />);
});
```

### 7.2 Theming
- `view.theme.enable(): Promise<void>` takes **no options**, per `@forge/bridge@7.5.0` `out/view/theme.d.ts`. It calls the bridge `enableTheming`.
- It sets `html[data-color-mode]` and `data-theme`. Read only `data-color-mode` (`D/design-tokens-and-theming/`, updated 2024-10-30). Use `--ds-*` CSS variables or `token()` from `@atlaskit/tokens`.
- **Typography theme and Atlassian Sans: UNVERIFIED.**
  - No Forge doc or bridge API enables a typography theme, and the design-tokens page predates it.
  - A developer-community thread (not primary) reports that `view.theme.enable()` only sets light and dark, and that apps set the typography value on `data-theme` by hand.
  - Fallback: style text with `font: var(--ds-font-body)` plus a system font stack.
  - Test on the demo site whether the `--ds-font-*` variables resolve.

### 7.3 Resolver and `invoke`

```ts
// Backend: D/runtime-reference/forge-resolver/  (context has accountId, accountType, extension, ...)
import Resolver from '@forge/resolver';
import { sql } from '@forge/sql';
const r = new Resolver();

r.define('getPiles', async ({ payload, context }) => { /* SELECT ... WHERE project_key = context.extension.project.key */ });

r.define('portalConfirm', async ({ payload, context }) => {
  if (context.accountType !== 'customer' && context.accountType !== 'licensed') return { ok: false };
  const key = context.extension.request.key;          // portal action extension context
  const kind = payload.status === 'moving' ? 'customer_moving' : 'customer_blocked';
  await sql.prepare(`INSERT INTO decisions (id, issue_key, kind, actor_id, created_at) VALUES (?, ?, ?, ?, NOW())`)
    .bindParams(crypto.randomUUID(), key, kind, context.accountId).execute();
  return { ok: true };
});

export const resolver = r.getDefinitions();           // manifest: handler index.resolver
```

```ts
// Frontend: D/apis-reference/ui-api-bridge/invoke/ ; D/apis-reference/ui-api-bridge/showFlag/ ; D/apis-reference/ui-api-bridge/router/
import { invoke, showFlag, router } from '@forge/bridge';

await invoke('portalConfirm', { status: 'blocked' });
showFlag({ id: 'pileup-saved', title: 'Thanks, we will look again', type: 'success', isAutoDismiss: true });
router.navigate({ target: 'issue', issueKey: 'SUP-123' });   // NavigationLocation is Preview (Jira/Confluence/Bitbucket)
router.navigate('/browse/SUP-123');                          // relative URL: no external-link prompt
```

`makeInvoke<Defs>()` and `makeResolver<Defs>()` give typed calls across the front and back end (`D/apis-reference/ui-api-bridge/invoke/`, `D/runtime-reference/forge-resolver/`).

### 7.4 CSP and fonts
From `D/manifest-reference/permissions/` (updated 2026-09-16) and `D/add-content-security-and-egress-controls/`.
- `permissions.content.styles: ['unsafe-inline']` is the only allowed value; the schema enum is `["unsafe-inline"]`. Add it only if the build injects `<style>` tags (Emotion and other `@atlaskit` CSS-in-JS do; this is my inference, **UNVERIFIED**).
- Adding any `unsafe-*` CSP option is a **major version change**. Include it in the first production deploy, before sharing the link.
- `permissions.external.fonts` holds external `font-src` sources. External styles need `external.styles` too ("include both").
- Any `external.*` entry is egress. It may cost Runs on Atlassian eligibility and is itself a major version change.
- Fonts bundled inside `frontend/dist` are same-resource assets, which the default CSP allows ("All scripts and assets … must come from the same resource directory"). Bundling Atlassian Sans files is a licensing question, **UNVERIFIED**.
- Base64 or data-URI fonts reportedly don't work (community thread, **UNVERIFIED**).

---

## 8. Distribution for judges, and the demo site

### 8.1 Commands
From `D/cli-reference/deploy/` and `D/cli-reference/install/` (both updated 2026-12-07).

```bash
forge deploy -e production --non-interactive                    # first prod deploy; add --approve MAJOR_VERSION_RULE when lint asks
forge install -e production --site <our-demo>.atlassian.net --product jira --non-interactive
forge install -e production --site <site> --product jira --upgrade --non-interactive   # after a major version
forge install list -e production
```

- `--confirm-scopes` skips the scope prompt.
- `--major-version <n>` installs an older major version.
- JSM modules live in Jira: install with `--product jira`. The CLI help lists only Jira, Confluence, Compass and Bitbucket.

### 8.2 "Start sharing" flow
From `D/distribute-your-apps/`, updated 2026-10-30.
1. Deploy to **production**.
2. In Developer Console, open the app → Distribution → Distribution controls → Edit.
3. Choose **Sharing**. "Sharing within organization" only lets admins in our org install, and judges are outside it.
4. Fill in the app details and select the Atlassian apps. Select **Jira only**: if you select Jira and Confluence, the site must run both.
5. Copy the installation link. The installer must be a site admin.

### 8.3 What blocks judges
- **Not sharing:** only contributors can install, and portal customers can't use the portal action (`D/access-to-forge-apps-for-unlicensed-users/`).
- **Licensing:** if `app.licensing` is enabled, or the app was submitted to Marketplace, it can't be shared by link. Leave licensing out.
- **Major versions after sharing:**
  - Adding a scope, a CSP option, an egress URL, `llm`, or a provider creates a major version. Judges' installs **stay on the old major** until their admin upgrades (`D/versions/`).
  - `forge version bulk-upgrade` can push only non-escalating majors, such as removing scopes or adding the `sql` module; `llm` is not listed as eligible.
  - **Freeze scopes, CSP and modules before sending the link.** Minor versions auto-apply.
- **LLM billing:** charged to *our* Developer Space, never to the judges' site. If our space has no payment method once usage passes the free threshold, every app in the space is blocked for customers after 14 days of pre-dunning (`D/developer-space/billing-for-developer-spaces/`).
- **Rovo:** the agent needs Rovo activated on the judges' site, and each user must Enable it in Browse Agents. MCP for external clients needs an admin to switch it on.
- **Trigger lag:** events can take up to 3 minutes, so the demo script should allow for it.
- **Schema timing:** on a fresh install the migration runs from the install event through the queue. Until it finishes, queries fail. Handle a "table doesn't exist" error in the UI.
- **Environment TTL:** from 2027-02-01, development and staging environments are deleted 90 and 180 days after the last deploy; production is unlimited (`D/deployment-time-to-live/`). Share production only.

### 8.4 Demo site
From `D/provision-a-demo-development-site/` (updated 2026-08-14) and the local `forge site --help` of CLI 16.1.0.

```bash
npm install -g @forge/cli@latest && forge login
forge site provision                       # returns the existing site if one is active
forge deploy && forge install --demo-site  # or -d ; cannot be combined with --site
forge site deactivate --force --non-interactive   # frees the slot; wait ~10-15 min, then provision again (CLI 16.1.0 CHANGELOG)
```

- What you get: Jira, Confluence, **Jira Service Management and Rovo**, all enterprise editions, with seeded data.
- Prerequisite: the latest CLI and a login.
- Limits: **one active demo site per developer**, active **90 days**, and the CLI cannot extend it. The pool can be at capacity ("No sites are currently available").
- `forge site provision` has no other flags.

---

## 9. Non-interactive login

From `D/cli-reference/login/` (updated 2026-12-07) and `D/getting-started/`.
- **Yes:** the CLI reads `FORGE_EMAIL` and `FORGE_API_TOKEN`, and they take precedence over saved credentials (`@forge/cli` 16.1.0 CHANGELOG). The not-logged-in error in `@forge/cli-shared@10.1.0` reads: `Not logged in. Run forge login, or set the FORGE_EMAIL and FORGE_API_TOKEN environment variables before trying again.`
- **The token must be an "API token with scopes":** id.atlassian.com → Security → API tokens → **Create API token with scopes** → app **Forge** → accept the default scopes → set an expiry.
- `forge login -t/--token` was **removed in CLI 16**. Use `cat token | forge login --email you@x --read-token`, which stores the credential in a 0600 file. Alternatively, export the two variables for every command.
- **Non-interactive mode:**
  - It turns on automatically when a known agent such as Claude Code runs the CLI.
  - It also needs `forge settings set usage-analytics <true|false>` once; otherwise every command fails with `MISSING_INPUT`. I saw this myself.
  - `forge lint` also needs a login.

```bash
# Owner, once (D/getting-started/ "Using environment variables to login")
read FORGE_EMAIL; read -s FORGE_API_TOKEN; export FORGE_EMAIL FORGE_API_TOKEN
forge settings set usage-analytics false --non-interactive
forge whoami --non-interactive
```

---

## 10. Changelog and doc gotchas that could break Pileup

Only the first changelog page (2026-12-02 to 12-10) could be read directly. Older pages load through an authenticated gateway. Items below come from that page, from deprecation notes on the module pages, and from the package changelogs. "Not read" marks an item whose changelog entry I didn't read myself.

1. **`app.rovo` required from 2027-01-05** for `rovo:skill` and `rovo:mcp`, but the current CLI schema rejects it (6.6). If the CLI isn't updated before then, drop `rovo:mcp` and `rovo:skill` rather than miss the deadline.
2. **Deployment TTL from 2027-02-01**: development 90 days, staging 180 days. Resources are deleted even while installed (`D/deployment-time-to-live/`, changelog 2026-12-07).
3. **Forge CLI 16:** `forge login -t` removed; credentials moved from keytar to a file, so log in again after upgrading; non-interactive mode by default for agents (CLI CHANGELOG).
4. **Node runtimes:** `nodejs26.x` (CLI 16.1.0 or later, changelog 2026-12-07), `nodejs24.x`, `nodejs22.x`. The schema still accepts `nodejs20.x`, but the docs no longer list it; don't use it.
5. **Forge LLM model churn:**
   - `claude-sonnet-4-5-20250929` is DEPRECATED.
   - New models reject `temperature` and `top_p`.
   - There is no free allowance.
   - Pin a model ID and check `list()` at runtime.
6. **`@forge/events` v1 syntax is deprecated** (`consumer.resolver`, plain push payload), and `crossVersion` is past its removal date (`D/manifest-reference/modules/consumer/`).
7. **Product full-page modules:** `jira:fullPage` and `confluence:fullPage` were deprecated in favour of `global:fullPage` (search snippet of `D/manifest-reference/modules/confluence-full-page/`; the changelog entry was not read). Pileup doesn't use them.
8. **Issue Glance is gone in the new issue view.** Use `jira:issueContext`, as done here (`D/manifest-reference/modules/jira-issue-context/` migration note).
9. **Egress and Runs on Atlassian:**
   - Any `permissions.external.fetch.backend` or `client` entry, or `inScopeEUD: true` analytics, can cost eligibility (`D/runs-on-atlassian/`, `D/runtime-egress-permissions/`).
   - Forge LLM and Forge SQL keep eligibility.
   - Atlassian API redirects need no egress entry.
   - Check with `forge eligibility -e production`.
   - Pileup as designed has **zero egress**. Keep the icon and fonts inside the resource.
10. **Jira field limit:** a 25 MB cap on previously unbounded fields, and a 500 MB total item size; 413 errors are possible (changelog 2026-12-10). The 1 MB rich-text comment cap still applies, so keep drafted comments small.
11. **JQL limits from 2027-01-11:** at most 1,000 local links per work item searchable, and the JQL Match API takes at most 50 IDs (Jira changelog 2026-12-11). This matters if piles are found by JQL over links.
12. **Feature Flags client SDK** no longer evaluates for anonymous users (2026-12-02). Not used here.
13. **Forge platform billing has applied since 2026-01-01.** All apps must belong to a Developer Space (`D/forge-platform-pricing/`, `D/developer-space/developer-space-apps/`).
14. **Doc errors to avoid:**
    - The JSM tutorial's `jiraServiceMangement:queuePage` typo.
    - The SQL page's default `migrationRunner` import.
    - `err.context?.responseText` in the LLM examples.
    - The SQL `errorCodes` constant lacks `SQL_POLICY_VIOLATION`.

---

## First deploy checklist (in order)

```bash
# 0. Owner gives: Atlassian email + scoped API token (Forge), and adds a payment method to the Developer Space (LLM).
export FORGE_EMAIL=... FORGE_API_TOKEN=...                       # section 9
forge settings set usage-analytics false --non-interactive
forge whoami --non-interactive

# 1. Developer Space + app id
forge developer-spaces list --non-interactive || forge developer-spaces create --name "Pileup" --non-interactive
forge register pileup --developer-space-id <id> --accept-terms --non-interactive   # writes app.id into manifest.yml

# 2. Deps and build
npm install @forge/api @forge/resolver @forge/events @forge/sql @forge/llm
(cd frontend && npm run build)                                     # -> frontend/dist/index.html (+ pileup.svg in public/)
# create rovo/prompt.md and skills/pileup-triage/SKILL.md (name must equal dir)

# 3. Lint, then deploy to development
forge lint --non-interactive
forge deploy --non-interactive

# 4. Demo site with JSM + Rovo
forge site provision --non-interactive
forge install --demo-site --product jira --non-interactive         # UNVERIFIED: whether --product is still asked with --demo-site

# 5. Smoke test (day 1 proofs)
#   - raise a portal request -> forge logs shows avi:jira:created:issue
#   - consumer ran, migrations listed, signature row written, LLM usage logged (record any billing error text)
#   - queue page under Queues > Apps; issueContext panel on a request; portal action visible to a customer account
#   - Rovo Chat > Browse Agents > Enable "Pileup"; Rovo Studio sees the MCP tools
forge logs -n 100 --non-interactive

# 6. Production + sharing
forge deploy -e production --non-interactive                       # add --approve MAJOR_VERSION_RULE if lint asks
forge install -e production --site <demo>.atlassian.net --product jira --non-interactive
forge eligibility -e production --non-interactive                  # expect Runs on Atlassian
# Developer Console > app > Distribution > Edit > Sharing > Jira only > copy link
# Freeze scopes/CSP/modules from here on; only minor versions after the link goes out.
```

---

## UNVERIFIED items

1. The exact error text or code from `@forge/llm` when the Developer Space has no billing set up.
2. That a portal-created request fires `avi:jira:created:issue`. It is inferred; prove it on day 1.
3. That `issue.fields.project.projectTypeKey` in event payloads equals `service_desk` for JSM projects. The value is documented for display conditions only.
4. Whether `GET /rest/api/3/user` returns `locale` for portal-only customer accounts under privacy controls.
5. That the `icon: resource:<key>;<path>` form works for `portalRequestViewAction`, whose doc calls the field a URL.
6. Whether the server already rejects `rovo:skill` or `rovo:mcp` apps without `app.rovo` before 2027-01-05, and which CLI version will accept `app.rovo`.
7. Whether `rovo:mcp` needs the `read:chat:rovo` scope. The tutorials don't use it.
8. The maximum number of actions per `rovo:agent`. Only the `rovo:mcp` limit of 50 tools is documented.
9. A typography theme or Atlassian Sans in Custom UI: no API in `@forge/bridge@7.5.0`, and the community workaround is not official. Licensing of bundled Atlassian Sans files is also unknown.
10. Whether the `@atlaskit` CSS-in-JS used in `frontend/` needs `permissions.content.styles: unsafe-inline` in the Forge iframe.
11. `entry` multi-page resources for JSM modules. The docs say "Jira and Confluence modules".
12. The runtime limit of product-event `trigger` functions. The invocation limits table names 25 s for user-led invocations and doesn't name triggers. Design for 25 s.
13. The interaction between the 5-minute LLM inference limit and the 180 s single-outbound-request limit for async events.
14. Whether `forge install --demo-site` still prompts for the product.
15. The resource count limit: 10 per `D/limits-app-developer/` versus 50 per `D/limits-resource/`.
16. Full 2026 changelog coverage. Only page 1 of the Forge changelog was readable; older entries came from doc pages, package changelogs and search snippets.
17. `QUERY_TIMED_OUT` at "2 seconds" versus the 5 s/10 s per-connection timeouts in the SQL limits table.
