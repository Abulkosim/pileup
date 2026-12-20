// Fake Jira Cloud site with one JSM service project, serving the REST endpoints Pileup and the seeder call,
// with the response shapes of the public API docs (research/forge-build.md section 1.10). It records product
// events in an outbox the test delivers to the trigger, as Forge would, minutes later.
export interface FakeIssue {
  key: string;
  id: string;
  projectKey: string;
  summary: string;
  description: string;
  reporter: string; // accountId
  creator?: string;
  /** Issue security level id. */
  security?: string;
  /** Set when the issue was moved: the key it answers under now. */
  movedTo?: string;
  createdMs: number;
  isRequest: boolean;
  issueTypeId: string;
  properties: Map<string, unknown>;
  comments: { id: string; body: string; public: boolean; author: string; authorType?: string; created?: string; properties?: Map<string, unknown> }[];
}

export interface Customer {
  accountId: string;
  emailAddress: string;
  displayName: string;
}

export interface OutboxEvent {
  eventType: string;
  changelog?: { items: { field: string; fromString: string | null; toString: string | null }[] };
  issue: { id?: string; key: string; fields: { project: { key: string; projectTypeKey: string }; reporter: { accountId: string } } };
  comment?: { jsdPublic: boolean; author: { accountId: string; accountType: string }; created: string };
  selfGenerated: boolean;
}

type Res = { status: number; json: unknown };
const res = (status: number, json: unknown = null): Res => ({ status, json });

export class FakeJiraSite {
  readonly appAccount = 'app-pileup';
  issues = new Map<string, FakeIssue>();
  customers = new Map<string, Customer>();
  deskCustomers = new Set<string>();
  orgs: { id: string; name: string; members: Set<string> }[] = [];
  deskOrgs = new Set<string>();
  links: { id?: string; type: string; inward: string; outward: string }[] = [];
  outbox: OutboxEvent[] = [];
  calls: { method: string; path: string; as: 'app' | 'user' }[] = [];
  private seq = 0;
  private ids = 0;
  /** Users who may not browse the project (asUser mypermissions). Default: everyone may. */
  browseDenied = new Set<string>();
  /** Users who are not agents of the service desk (SERVICEDESK_AGENT). Default: everyone is. */
  notAgents = new Set<string>();
  /** Users who may not create issues in the project. */
  cannotCreate = new Set<string>();
  /** Per user, issue keys they cannot open (issue security). */
  hidden = new Map<string, Set<string>>();
  /** Per user and permission (ADD_COMMENTS, LINK_ISSUES), issue keys where they lack it. */
  denied = new Map<string, Map<string, Set<string>>>();
  /** Link types on the site. */
  linkTypes = [
    { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
    { id: '2', name: 'Relates', inward: 'relates to', outward: 'relates to' },
    { id: '3', name: 'Problem/Incident', inward: 'is caused by', outward: 'causes' },
  ];
  issueTypeNames: Record<string, { name: string; subtask: boolean }> = {
    '10': { name: 'Service request', subtask: false },
    '12': { name: 'Incident', subtask: false },
    '13': { name: 'Sub-task', subtask: true },
    '14': { name: 'Task', subtask: false },
  };
  /** Per issue type id, fields an issue create requires beyond project, type and summary (createmeta). */
  createRequires: Record<string, { fieldId: string; required: boolean; hasDefaultValue: boolean }[]> = {};
  /** The desk's request types, in the desk's order, with their fields. */
  requestTypes: { id: string; name: string; fields: { fieldId: string; required: boolean }[] }[] = [
    { id: '11', name: 'Report a problem', fields: [{ fieldId: 'summary', required: true }, { fieldId: 'description', required: false }] },
  ];
  /** Bodies of POST /rest/servicedeskapi/request, in order. */
  requestPosts: { body: any; as: 'app' | 'user' }[] = [];
  /** Async hook before every call (interleaving injection). */
  hook: ((method: string, path: string, as: 'app' | 'user') => Promise<void> | void) | null = null;
  private clock = Date.parse('2026-01-01T00:00:00Z');
  /** Strictly increasing comment times, so "newest first" is well defined. */
  private tick() {
    this.clock = Math.max(this.clock + 1000, Date.now());
    return new Date(this.clock).toISOString();
  }
  private canSee(user: string, key: string) {
    return !this.hidden.get(user)?.has(key);
  }
  hide(user: string, key: string) {
    (this.hidden.get(user) ?? this.hidden.set(user, new Set()).get(user)!).add(key);
  }
  deny(user: string, perm: string, key: string) {
    const m = this.denied.get(user) ?? this.denied.set(user, new Map()).get(user)!;
    (m.get(perm) ?? m.set(perm, new Set()).get(perm)!).add(key);
  }
  /**
   * JSM's behavior for an app-authored platform comment without `sd.public.comment`: shown as internal (as reported in
   * JSDCLOUD-1505). An explicit { internal: false } makes it public.
   */
  appCommentsInternalByDefault = true;
  /** Issues where JSM makes every new comment internal whatever the request says (a misconfigured site). */
  forceInternal = new Set<string>();
  /** Edits an issue and emits the updated event with its changelog. */
  editIssue(key: string, f: { summary?: string; description?: string; reporter?: string; security?: string | null }) {
    const is = this.issues.get(key)!;
    const items: { field: string; fromString: string | null; toString: string | null }[] = [];
    if (f.summary !== undefined) items.push({ field: 'summary', fromString: is.summary, toString: (is.summary = f.summary) });
    if (f.description !== undefined) items.push({ field: 'description', fromString: is.description, toString: (is.description = f.description) });
    if (f.reporter !== undefined) items.push({ field: 'reporter', fromString: is.reporter, toString: (is.reporter = f.reporter) });
    if (f.security !== undefined) {
      items.push({ field: 'security', fromString: is.security ?? null, toString: f.security });
      is.security = f.security ?? undefined;
    }
    this.outbox.push({ eventType: 'avi:jira:updated:issue', issue: { id: is.id, ...this.payload(is) } as OutboxEvent['issue'], changelog: { items }, selfGenerated: false } as OutboxEvent);
  }
  /** Moves an issue to another project: it answers under its new key (the old key redirects), with an event. */
  moveIssue(key: string, newKey: string) {
    const is = this.issues.get(key)!;
    const moved = { ...is, key: newKey, projectKey: newKey.split('-')[0]! };
    this.issues.set(newKey, moved);
    is.movedTo = newKey;
    this.outbox.push({ eventType: 'avi:jira:updated:issue', issue: { id: is.id, ...this.payload(moved) } as OutboxEvent['issue'], changelog: { items: [{ field: 'Key', fromString: key, toString: newKey }, { field: 'project', fromString: is.projectKey, toString: moved.projectKey }] }, selfGenerated: false } as OutboxEvent);
  }
  /** The issue a key reaches: itself, or where it was moved. */
  private resolve(key: string): FakeIssue | undefined {
    let is = this.issues.get(key);
    for (let i = 0; is?.movedTo && i < 5; i++) is = this.issues.get(is.movedTo);
    return is;
  }

  /** Deletes an issue and emits the event Jira would. */
  deleteIssue(key: string) {
    const is = this.issues.get(key)!;
    this.issues.delete(key);
    this.outbox.push({ eventType: 'avi:jira:deleted:issue', issue: { id: is.id, ...this.payload(is) } as OutboxEvent['issue'], selfGenerated: false });
  }
  /** Inject failures: return `status` for the next call that matches (once each). */
  failures: { method: string; re: RegExp; status: number; afterEffect?: boolean }[] = [];

  /** The user an asUser() call acts as. */
  currentUser = 'agent-1';

  constructor(
    readonly projectKey = 'DEMO',
    readonly deskId = '7',
  ) {}

  /** A plain Jira issue in a non-JSM project, for filtering tests. */
  addSoftwareIssue(key: string) {
    this.issues.set(key, { key, id: String(++this.ids), projectKey: key.split('-')[0]!, summary: 'x', description: '', reporter: 'u', createdMs: Date.now(), isRequest: false, issueTypeId: '1', properties: new Map(), comments: [] });
  }

  writes() {
    return this.calls.filter((c) => c.method !== 'GET' && !(c.method === 'POST' && (c.path.startsWith('/rest/api/3/search/jql') || c.path.startsWith('/rest/api/3/permissions/check') || c.path.startsWith('/rest/api/3/issue/bulkfetch'))));
  }

  handle(method: string, fullPath: string, body: any, as: 'app' | 'user'): Res {
    this.calls.push({ method, path: fullPath, as });
    const f = this.failures.findIndex((x) => x.method === method && x.re.test(fullPath));
    if (f >= 0) {
      const fail = this.failures[f]!;
      this.failures.splice(f, 1);
      if (!fail.afterEffect) return res(fail.status, { errorMessages: ['injected failure'] });
      // The call takes effect but the caller sees an error (a lost response).
      this.route(method, fullPath, body, as);
      return res(fail.status, { errorMessages: ['injected failure after effect'] });
    }
    return this.route(method, fullPath, body, as);
  }

  private route(method: string, fullPath: string, body: any, as: 'app' | 'user'): Res {
    const [path, qs] = fullPath.split('?') as [string, string | undefined];
    const q = new URLSearchParams(qs ?? '');
    const m = (re: RegExp) => re.exec(path);
    let r: RegExpExecArray | null;

    // ---- JSM service desk API
    if (method === 'GET' && path === '/rest/servicedeskapi/servicedesk') return res(200, { values: [{ id: this.deskId, projectKey: this.projectKey, projectName: 'Demo desk' }], isLastPage: true });
    if (method === 'GET' && (r = m(/^\/rest\/servicedeskapi\/servicedesk\/(\w+)\/requesttype$/))) return res(200, { values: this.requestTypes.map((t) => ({ id: t.id, name: t.name })), isLastPage: true });
    if (method === 'GET' && (r = m(/^\/rest\/servicedeskapi\/servicedesk\/\w+\/requesttype\/(\w+)\/field$/))) {
      const t = this.requestTypes.find((x) => x.id === r![1]);
      return t ? res(200, { requestTypeFields: t.fields }) : res(404);
    }
    if (method === 'GET' && (r = m(/^\/rest\/servicedeskapi\/servicedesk\/\w+\/customer$/))) {
      const query = (q.get('query') ?? '').toLowerCase();
      const values = [...this.customers.values()].filter((c) => this.deskCustomers.has(c.accountId) && c.emailAddress.toLowerCase().includes(query));
      return res(200, { values, isLastPage: true });
    }
    if (method === 'POST' && path === '/rest/servicedeskapi/customer') {
      const email = String(body.email).toLowerCase();
      if (this.customers.has(email)) return res(400, { errorMessage: 'An account already exists for this email' });
      const c = { accountId: `cust-${this.customers.size + 1}`, emailAddress: email, displayName: body.displayName };
      this.customers.set(email, c);
      return res(201, c);
    }
    if (method === 'POST' && (r = m(/^\/rest\/servicedeskapi\/servicedesk\/\w+\/customer$/))) {
      for (const id of body.accountIds) this.deskCustomers.add(id);
      return res(204);
    }
    if (method === 'GET' && path === '/rest/servicedeskapi/organization') {
      const acc = q.get('accountId');
      const list = acc ? this.orgs.filter((o) => o.members.has(acc)) : this.orgs;
      return res(200, { values: list.map((o) => ({ id: o.id, name: o.name })), isLastPage: true });
    }
    if (method === 'POST' && path === '/rest/servicedeskapi/organization') {
      const o = { id: String(100 + this.orgs.length), name: body.name, members: new Set<string>() };
      this.orgs.push(o);
      return res(201, { id: o.id, name: o.name });
    }
    if (method === 'POST' && (r = m(/^\/rest\/servicedeskapi\/servicedesk\/\w+\/organization$/))) {
      this.deskOrgs.add(String(body.organizationId));
      return res(204);
    }
    if (method === 'POST' && (r = m(/^\/rest\/servicedeskapi\/organization\/(\w+)\/user$/))) {
      const o = this.orgs.find((x) => x.id === r![1]);
      if (!o) return res(404);
      for (const id of body.accountIds) o.members.add(id);
      return res(204);
    }
    if (method === 'POST' && path === '/rest/servicedeskapi/request') {
      this.requestPosts.push({ body, as });
      if (String(body.serviceDeskId) !== this.deskId) return res(400);
      if (!this.requestTypes.some((t) => t.id === String(body.requestTypeId))) return res(400, { errorMessage: 'no such request type' });
      // Without raiseOnBehalfOf, the calling user raises the request and is its reporter.
      const reporter = body.raiseOnBehalfOf === undefined && as === 'user' ? { accountId: this.currentUser } : [...this.customers.values()].find((c) => c.accountId === body.raiseOnBehalfOf);
      if (!reporter || (body.raiseOnBehalfOf !== undefined && !this.deskCustomers.has(reporter.accountId))) return res(400, { errorMessage: 'raiseOnBehalfOf is not a customer of this service desk' });
      const key = `${this.projectKey}-${++this.seq}`;
      const issue: FakeIssue = {
        key,
        id: String(++this.ids),
        projectKey: this.projectKey,
        summary: body.requestFieldValues.summary,
        description: body.requestFieldValues.description ?? '',
        reporter: reporter.accountId,
        creator: as === 'user' ? this.currentUser : this.appAccount,
        createdMs: Date.now(),
        isRequest: true,
        issueTypeId: '10',
        properties: new Map(),
        comments: [],
      };
      this.issues.set(key, issue);
      this.outbox.push({ eventType: 'avi:jira:created:issue', issue: this.payload(issue), selfGenerated: as === 'app' });
      return res(201, { issueId: issue.id, issueKey: key, createdDate: this.date(issue.createdMs) });
    }
    if (method === 'GET' && (r = m(/^\/rest\/servicedeskapi\/request\/([A-Z0-9_]+-\d+)$/))) {
      const is = this.resolve(r[1]!);
      if (!is || !is.isRequest || (as === 'user' && !this.canSee(this.currentUser, is.key))) return res(404, { errorMessage: 'Request does not exist' });
      const c = [...this.customers.values()].find((x) => x.accountId === is.reporter);
      return res(200, {
        issueId: is.id,
        issueKey: is.key,
        serviceDeskId: this.deskId,
        createdDate: this.date(is.createdMs),
        reporter: c ? { accountId: is.reporter, emailAddress: c.emailAddress, displayName: c.displayName } : { accountId: is.reporter, emailAddress: `${is.reporter}@agents.example`, displayName: `Agent ${is.reporter}` },
        requestFieldValues: [
          { fieldId: 'summary', label: 'Summary', value: is.summary },
          { fieldId: 'description', label: 'Description', value: is.description },
        ],
      });
    }
    if (method === 'GET' && (r = m(/^\/rest\/servicedeskapi\/request\/([A-Z0-9_]+-\d+)\/comment\/(\w+)$/))) {
      const c = this.resolve(r[1]!)?.comments.find((x) => x.id === r![2]);
      return c ? res(200, { id: c.id, body: c.body, public: c.public }) : res(404);
    }
    if ((r = m(/^\/rest\/servicedeskapi\/request\/([A-Z0-9_]+-\d+)\/comment$/))) {
      const is = this.issues.get(r[1]!);
      if (!is || !is.isRequest) return res(404);
      if (method === 'GET') {
        const start = Number(q.get('start') ?? 0);
        const limit = Number(q.get('limit') ?? 50);
        const all = is.comments.filter((c) => (q.get('public') === 'false' ? !c.public : true) && (q.get('internal') === 'false' ? c.public : true));
        const values = all.slice(start, start + limit).map((c) => ({ id: c.id, body: c.body, public: c.public, author: { accountId: c.author } }));
        return res(200, { values, start, size: values.length, isLastPage: start + limit >= all.length });
      }
      if (method === 'POST') {
        const c = { id: String(5000 + this.ids++), body: String(body.body), public: body.public !== false, author: as === 'app' ? this.appAccount : this.currentUser, authorType: as === 'app' ? 'app' : 'customer', created: this.tick() };
        is.comments.push(c);
        this.outbox.push({
          eventType: 'avi:jira:commented:issue',
          issue: this.payload(is),
          comment: { jsdPublic: c.public, author: { accountId: c.author, accountType: as === 'app' ? 'app' : 'atlassian' }, created: new Date().toISOString() },
          selfGenerated: as === 'app',
        });
        return res(201, { id: c.id, body: c.body, public: c.public, author: { accountId: c.author } });
      }
    }

    // ---- Jira platform API
    if (method === 'GET' && path === '/rest/api/3/mypermissions') {
      const u = this.currentUser;
      const inProject = as === 'user' && !this.browseDenied.has(u) && q.get('projectKey') === this.projectKey;
      const has: Record<string, boolean> = { BROWSE_PROJECTS: inProject, SERVICEDESK_AGENT: inProject && !this.notAgents.has(u), CREATE_ISSUES: inProject && !this.cannotCreate.has(u) };
      const want = (q.get('permissions') ?? '').split(',').filter(Boolean);
      return res(200, { permissions: Object.fromEntries(want.map((k) => [k, { key: k, havePermission: has[k] === true }])) });
    }
    if (method === 'POST' && path === '/rest/api/3/issue/bulkfetch') {
      const issues = (body.issueIdsOrKeys as string[])
        .map((x) => [...this.issues.values()].find((i) => !i.movedTo && (i.key === x || i.id === x)))
        .filter((i): i is FakeIssue => !!i)
        .map((is) => ({ id: is.id, key: is.key, fields: { reporter: { accountId: is.reporter }, security: is.security ? { id: is.security } : null, project: { key: is.projectKey }, issuetype: { id: is.issueTypeId, ...(this.issueTypeNames[is.issueTypeId] ?? { name: 'Task', subtask: false }) } } }));
      return res(200, { issues, issueErrors: [] });
    }
    if (method === 'GET' && path === '/rest/api/3/myself') return res(200, { accountId: as === 'app' ? this.appAccount : this.currentUser });
    if (method === 'POST' && path === '/rest/api/3/permissions/check') {
      if (as !== 'user') return res(403);
      const u = this.currentUser;
      const out = (body.projectPermissions ?? []).flatMap((pp: { permissions: string[]; issues?: number[] }) =>
        pp.permissions.map((perm) => ({
          permission: perm,
          issues: (pp.issues ?? []).filter((id) => {
            const is = [...this.issues.values()].find((i) => i.id === String(id));
            if (!is || this.browseDenied.has(u) || !this.canSee(u, is.key)) return false;
            return !this.denied.get(u)?.get(perm)?.has(is.key);
          }),
          projects: [],
        })),
      );
      return res(200, { projectPermissions: out, globalPermissions: [] });
    }
    if ((r = m(/^\/rest\/api\/3\/issue\/([A-Z0-9_]+-\d+)\/comment$/))) {
      const is = this.issues.get(r[1]!);
      if (!is) return res(404);
      if (method === 'POST') {
        const props = new Map<string, unknown>((body.properties ?? []).map((p: { key: string; value: unknown }) => [p.key, p.value]));
        const flag = (props.get('sd.public.comment') as { internal?: boolean } | undefined)?.internal;
        const internal = this.forceInternal.has(is.key) || flag === true || (flag === undefined && as === 'app' && this.appCommentsInternalByDefault);
        const text = (body.body?.content ?? []).map((p: { content?: { text?: string }[] }) => (p.content ?? []).map((x) => x.text ?? '').join('')).join('\n\n');
        const c = { id: String(5000 + this.ids++), body: text, public: !internal, author: as === 'app' ? this.appAccount : this.currentUser, authorType: as === 'app' ? 'app' : 'atlassian', created: this.tick(), properties: props };
        is.comments.push(c);
        this.outbox.push({ eventType: 'avi:jira:commented:issue', issue: this.payload(is), comment: { jsdPublic: c.public, author: { accountId: c.author, accountType: c.authorType }, created: c.created }, selfGenerated: as === 'app' });
        return res(201, { id: c.id, author: { accountId: c.author, accountType: c.authorType }, created: c.created });
      }
      if (method === 'GET') {
        const startAt = Number(q.get('startAt') ?? 0);
        const max = Number(q.get('maxResults') ?? 50);
        const all = q.get('orderBy') === '-created' ? [...is.comments].reverse() : [...is.comments];
        const page = all.slice(startAt, startAt + max).map((c) => ({
          id: c.id,
          created: c.created,
          author: { accountId: c.author, accountType: c.authorType ?? (c.author === this.appAccount ? 'app' : 'customer') },
          ...(q.get('expand')?.includes('properties') ? { properties: [...(c.properties ?? new Map()).entries()].map(([key, value]) => ({ key, value })) } : {}),
        }));
        return res(200, { startAt, maxResults: max, total: all.length, comments: page });
      }
    }
    if ((r = m(/^\/rest\/api\/3\/issue\/([A-Z0-9_]+-\d+)\/properties\/([\w.]+)$/))) {
      const is = this.issues.get(r[1]!);
      if (!is) return res(404);
      if (method === 'PUT') {
        const existed = is.properties.has(r[2]!);
        is.properties.set(r[2]!, body);
        return res(existed ? 200 : 201);
      }
      if (method === 'GET') return is.properties.has(r[2]!) ? res(200, { key: r[2], value: is.properties.get(r[2]!) }) : res(404, { errorMessages: ['The property was not found'] });
    }
    if (method === 'GET' && (r = m(/^\/rest\/api\/3\/issue\/([A-Z0-9_]+-\d+)$/))) {
      const is = this.resolve(r[1]!);
      if (!is || (as === 'user' && (this.browseDenied.has(this.currentUser) || !this.canSee(this.currentUser, is.key)))) return res(404);
      const issuelinks = this.links
        .filter((l) => l.inward === is.key || l.outward === is.key)
        .map((l) => (l.inward === is.key ? { id: l.id, type: { name: l.type }, outwardIssue: { key: l.outward } } : { id: l.id, type: { name: l.type }, inwardIssue: { key: l.inward } }));
      return res(200, { id: is.id, key: is.key, fields: { issuelinks, reporter: { accountId: is.reporter }, security: is.security ? { id: is.security } : null, project: { key: is.projectKey }, issuetype: { id: is.issueTypeId, ...(this.issueTypeNames[is.issueTypeId] ?? { name: 'Task', subtask: false }) } } });
    }
    if (method === 'GET' && path === '/rest/api/3/issueLinkType') return res(200, { issueLinkTypes: this.linkTypes });
    if (method === 'POST' && path === '/rest/api/3/issueLink') {
      if (!this.issues.has(body.inwardIssue.key) || !this.issues.has(body.outwardIssue.key)) return res(404);
      if (!this.linkTypes.some((t) => t.name === body.type.name)) return res(400, { errorMessages: ['No issue link type'] });
      this.links.push({ id: String(20000 + this.links.length), type: body.type.name, inward: body.inwardIssue.key, outward: body.outwardIssue.key });
      return res(201);
    }
    if (method === 'DELETE' && (r = m(/^\/rest\/api\/3\/issueLink\/(\w+)$/))) {
      const i = this.links.findIndex((l) => l.id === r![1]);
      if (i < 0) return res(404);
      this.links.splice(i, 1);
      return res(204);
    }
    if (method === 'GET' && (r = m(/^\/rest\/api\/3\/issue\/createmeta\/(\w+)\/issuetypes\/(\w+)$/))) {
      if (!this.issueTypeNames[r[2]!]) return res(404);
      const base = ['project', 'issuetype', 'summary'].map((fieldId) => ({ fieldId, key: fieldId, required: true, hasDefaultValue: false }));
      const fields = [...base, { fieldId: 'reporter', key: 'reporter', required: true, hasDefaultValue: true }, ...(this.createRequires[r[2]!] ?? []).map((f) => ({ ...f, key: f.fieldId }))];
      return res(200, { fields, maxResults: 200, startAt: 0, total: fields.length });
    }
    if (method === 'GET' && (r = m(/^\/rest\/api\/3\/issue\/createmeta\/(\w+)\/issuetypes$/)))
      return res(200, { issueTypes: Object.entries(this.issueTypeNames).map(([id, t]) => ({ id, ...t })), total: Object.keys(this.issueTypeNames).length });
    if (method === 'POST' && path === '/rest/api/3/issue') {
      const tid = String(body.fields.issuetype?.id);
      if (!this.issueTypeNames[tid]) return res(400, { errors: { issuetype: 'valid issue type is required' } });
      const missing = (this.createRequires[tid] ?? []).filter((f) => f.required && !f.hasDefaultValue && body.fields[f.fieldId] === undefined);
      if (missing.length) return res(400, { errors: Object.fromEntries(missing.map((f) => [f.fieldId, 'required'])) });
      const key = `${body.fields.project.key}-${++this.seq}`;
      const props = new Map<string, unknown>((body.properties ?? []).map((p: { key: string; value: unknown }) => [p.key, p.value]));
      const desc = (body.fields.description?.content ?? []).map((p: { content?: { text?: string }[] }) => (p.content ?? []).map((x) => x.text ?? '').join('')).join('\n\n');
      this.issues.set(key, { key, id: String(++this.ids), projectKey: body.fields.project.key, summary: body.fields.summary, description: desc, reporter: this.appAccount, createdMs: Date.now(), isRequest: false, issueTypeId: body.fields.issuetype.id, properties: props, comments: [] });
      return res(201, { id: String(this.ids), key });
    }
    if (method === 'POST' && path === '/rest/api/3/search/jql') {
      const proj = /project = "?(\w+)"?/.exec(body.jql)?.[1];
      const desc = /ORDER BY created DESC/i.test(body.jql);
      const tok = /issue\.property\[pileup\.incident\]\.token = "([^"]+)"/.exec(body.jql)?.[1];
      const asc = /ORDER BY created ASC/i.test(body.jql);
      const all = [...this.issues.values()]
        .filter((i) => !proj || i.projectKey === proj)
        .filter((i) => !tok || (i.properties.get('pileup.incident') as { token?: string } | undefined)?.token === tok)
        .sort((a, b) => (desc && !asc ? -1 : 1) * (Number(a.id) - Number(b.id)));
      const start = Number(body.nextPageToken ?? 0);
      const page = all.slice(start, start + (body.maxResults ?? 50));
      const next = start + page.length < all.length ? String(start + page.length) : undefined;
      return res(200, {
        issues: page.map((i) => ({
          key: i.key,
          fields: {
            summary: i.summary,
            created: new Date(i.createdMs).toISOString(),
            reporter: { accountId: i.reporter },
            creator: { accountId: i.creator ?? i.reporter, accountType: (i.creator ?? i.reporter) === this.appAccount ? 'app' : 'atlassian' },
            project: { key: i.projectKey },
            issuetype: { id: i.issueTypeId, ...(this.issueTypeNames[i.issueTypeId] ?? { name: 'Task', subtask: false }) },
          },
          properties: Object.fromEntries((body.properties ?? []).filter((k: string) => i.properties.has(k)).map((k: string) => [k, i.properties.get(k)])),
        })),
        ...(next ? { nextPageToken: next } : { isLast: true }),
      });
    }
    return res(404, { errorMessages: [`fake site has no ${method} ${path}`] });
  }

  private payload(is: FakeIssue): OutboxEvent['issue'] {
    return { key: is.key, fields: { project: { key: is.projectKey, projectTypeKey: 'service_desk' }, reporter: { accountId: is.reporter } } };
  }

  private date(ms: number) {
    // JSM's iso8601 form: "+0000" offset, no colon.
    return { iso8601: new Date(ms).toISOString().replace(/\.\d{3}Z$/, '+0000'), epochMillis: ms };
  }
}

export let site = new FakeJiraSite();
export function resetSite(s = new FakeJiraSite()): FakeJiraSite {
  site = s;
  return s;
}

/** The fake `api.asApp().requestJira(route, init)` (and asUser with `as = 'user'`), with a fetch-like Response. */
export async function requestJira(r: { value: string }, init: { method?: string; body?: string } = {}, as: 'app' | 'user' = 'app') {
  if (site.hook) await site.hook(init.method ?? 'GET', r.value, as);
  const out = site.handle(init.method ?? 'GET', r.value, init.body ? JSON.parse(init.body) : undefined, as);
  const text = out.json === null || out.json === undefined ? '' : JSON.stringify(out.json);
  return { ok: out.status >= 200 && out.status < 300, status: out.status, text: async () => text, json: async () => out.json };
}

/** The seeder's HTTP port, as the site admin. */
export const requestJiraAsUser = (r: { value: string }, init?: { method?: string; body?: string }) => requestJira(r, init, 'user');

export const userHttp = async (method: string, path: string, body?: unknown) => site.handle(method, path, body, 'user');
