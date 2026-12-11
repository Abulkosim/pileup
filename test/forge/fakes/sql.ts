// Fake of @forge/sql: an in-memory SQLite database behind the real package's API shape
// (sql.prepare(q).bindParams(...).execute() -> { rows }, executeDDL, migrationRunner).
//
// Faithfulness to Forge SQL (TiDB, MySQL dialect):
// - Every statement must parse as MySQL (node-sql-parser) and be exactly one statement (Forge rule).
// - Forge query-policy violations are rejected: SET (other than @var), USE, PREPARE, SHOW other than
//   TABLES/COLUMNS/INDEXES, AUTO_INCREMENT and FOREIGN KEY (advised against), SLEEP/BENCHMARK.
// - MySQL-only syntax is translated for SQLite: ON DUPLICATE KEY UPDATE c = VALUES(c) becomes
//   ON CONFLICT DO UPDATE SET c = excluded.c; the self-assign no-op form becomes ON CONFLICT DO NOTHING.
// - Results: SELECT rows as plain objects; DML as UpdateQueryResponse { affectedRows, insertId, ... }.
// - Missing tables raise "Table '...' doesn't exist", as TiDB does.
// - UPDATE reports MySQL's affected rows: rows whose values changed (not rows matched, which is SQLite's count).
//   A fenced UPDATE that writes the values a row already has reports 0, as TiDB/MySQL do without CLIENT_FOUND_ROWS.
import { DatabaseSync } from 'node:sqlite';
import pkg from 'node-sql-parser';

const { Parser } = pkg;
const parser = new Parser();

export interface Logged {
  query: string;
  params: unknown[];
  write: boolean;
}

class FakeSqlError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const POLICY: [RegExp, string][] = [
  [/^\s*SET\s+(?!@)/i, 'SET is not allowed (only @var assignments)'],
  [/^\s*USE\s/i, 'USE is not allowed'],
  [/^\s*PREPARE\s/i, 'SQL-level PREPARE is not allowed'],
  [/^\s*SHOW\s+(?!TABLES|COLUMNS|INDEXES)/i, 'SHOW is limited to TABLES, COLUMNS and INDEXES'],
  [/AUTO_INCREMENT/i, 'AUTO_INCREMENT is advised against in Forge SQL'],
  [/FOREIGN\s+KEY|REFERENCES\s/i, 'foreign keys are not supported'],
  [/\b(SLEEP|BENCHMARK)\s*\(/i, 'SLEEP and BENCHMARK are audited'],
];

export function toSqlite(q: string): string {
  const i = q.search(/ON DUPLICATE KEY UPDATE/i);
  if (i < 0) return q;
  const head = q.slice(0, i);
  const tail = q.slice(i + 'ON DUPLICATE KEY UPDATE'.length).trim();
  if (/^(\w+)\s*=\s*\1$/.test(tail)) return `${head}ON CONFLICT DO NOTHING`;
  return `${head}ON CONFLICT DO UPDATE SET ${tail.replace(/VALUES\((\w+)\)/gi, 'excluded.$1')}`;
}

export class FakeForgeSql {
  db = new DatabaseSync(':memory:');
  log: Logged[] = [];
  enqueued: { name: string; statement: string }[] = [];
  /** Throw on the next statement matching this pattern (once). */
  failNext: { re: RegExp; error: string } | null = null;
  /** Async hook before every statement (interleaving and crash injection: throw to stop the caller there). */
  hook: ((query: string, params: unknown[]) => Promise<void> | void) | null = null;

  reset(): void {
    this.db.close();
    this.db = new DatabaseSync(':memory:');
    this.log = [];
    this.failNext = null;
    this.hook = null;
  }

  validate(query: string): void {
    for (const [re, msg] of POLICY) if (re.test(query)) throw new FakeSqlError('SQL_POLICY_VIOLATION', msg);
    let ast: unknown;
    try {
      // TiDB accepts IF NOT EXISTS on ADD COLUMN and CREATE INDEX; the parser does not, so it checks the rest.
      ast = parser.astify(query.replace(/\b(ADD COLUMN|CREATE INDEX) IF NOT EXISTS\b/i, '$1'), { database: 'MySQL' });
    } catch (e) {
      throw new FakeSqlError('INVALID_SQL_QUERY', `not valid MySQL: ${String((e as Error).message).slice(0, 200)}\n${query}`);
    }
    if (Array.isArray(ast) && ast.length !== 1) throw new FakeSqlError('INVALID_SQL_QUERY', 'one statement per call');
  }

  execute(query: string, params: unknown[] = []): { rows: unknown } {
    this.validate(query);
    const write = !/^\s*SELECT/i.test(query);
    this.log.push({ query, params, write });
    if (this.failNext && this.failNext.re.test(query)) {
      const err = this.failNext.error;
      this.failNext = null;
      throw new FakeSqlError('SQL_EXECUTION_ERROR', err);
    }
    const bound = params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p)) as (string | number | null)[];
    this.rejectAmbiguous(query);
    // ALTER TABLE ... ADD COLUMN IF NOT EXISTS: a no-op when the column exists (SQLite has no such clause).
    const addCol = /^\s*ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+) ([\s\S]+)$/i.exec(query);
    if (addCol) {
      if (!this.columns(addCol[1]!).includes(addCol[2]!.toLowerCase())) this.db.exec(`ALTER TABLE ${addCol[1]} ADD COLUMN ${addCol[2]} ${addCol[3]}`);
      return { rows: { affectedRows: 0, insertId: 0, fieldCount: 0, info: '', serverStatus: 0, warningStatus: 0 } };
    }
    try {
      const stmt = this.db.prepare(toSqlite(query));
      if (!write) return { rows: stmt.all(...bound).map((r) => ({ ...r })) };
      const changed = this.changedRows(query, bound, () => stmt.run(...bound));
      if (changed !== null) return { rows: { affectedRows: changed, insertId: 0, fieldCount: 0, info: '', serverStatus: 0, warningStatus: 0 } };
      const r = stmt.run(...bound);
      return { rows: { affectedRows: Number(r.changes), insertId: Number(r.lastInsertRowid), fieldCount: 0, info: '', serverStatus: 0, warningStatus: 0 } };
    } catch (e) {
      const m = /no such table: (\w+)/.exec(String((e as Error).message));
      if (m) throw new FakeSqlError('SQL_EXECUTION_ERROR', `Table 'forge.${m[1]}' doesn't exist`);
      throw new FakeSqlError('SQL_EXECUTION_ERROR', `${(e as Error).message}\n${query}`);
    }
  }

  private columns(table: string): string[] {
    return (this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name.toLowerCase());
  }

  /**
   * TiDB resolves names before it reads any row: in INSERT ... SELECT ... ON DUPLICATE KEY UPDATE, an unqualified
   * column that exists in both the target and a source table is "ambiguous", even when the source is empty.
   */
  private rejectAmbiguous(query: string): void {
    const m = /^\s*INSERT INTO (\w+)[\s\S]*?\bSELECT\b[\s\S]*?\bFROM (\w+)[\s\S]*?ON DUPLICATE KEY UPDATE ([\s\S]+)$/i.exec(query);
    if (!m) return;
    const [, target, source, update] = m as unknown as [string, string, string, string];
    const both = new Set(this.columns(target).filter((c) => this.columns(source).includes(c)));
    // The right-hand side of each assignment (the left names the target's own column).
    const rhs = update.split(',').map((a) => a.slice(a.indexOf('=') + 1)).join(' ');
    const bare = rhs.replace(/VALUES\(\w+\)/gi, '').replace(/\w+\.\w+/g, '').match(/\b[a-z_][a-z0-9_]*\b/gi) ?? [];
    const amb = bare.find((w) => both.has(w.toLowerCase()));
    if (amb) throw new FakeSqlError('SQL_EXECUTION_ERROR', `Column '${amb}' in field list is ambiguous`);
  }

  /** For an UPDATE: runs it and counts the rows whose values changed (MySQL semantics). Null for other statements. */
  private changedRows(query: string, bound: (string | number | null)[], runIt: () => unknown): number | null {
    const m = /^\s*UPDATE\s+(\w+)\s+SET\s+([\s\S]+?)\s+WHERE\s+([\s\S]+)$/i.exec(query);
    if (!m) return null;
    const [, table, set, where] = m as unknown as [string, string, string, string];
    const nSet = (set.match(/\?/g) ?? []).length;
    const whereParams = bound.slice(nSet);
    const before = new Map<number, string>(
      (this.db.prepare(`SELECT rowid AS __rid, * FROM ${table} WHERE ${where}`).all(...whereParams) as Record<string, unknown>[]).map((r) => [Number(r.__rid), JSON.stringify(r)]),
    );
    runIt();
    let changed = 0;
    for (const [rid, was] of before) {
      const now = this.db.prepare(`SELECT rowid AS __rid, * FROM ${table} WHERE rowid = ?`).get(rid);
      if (JSON.stringify(now) !== was) changed++;
    }
    return changed;
  }

  /** Rows of a table, bypassing the log (for assertions). */
  rows(table: string): Record<string, unknown>[] {
    return this.db.prepare(`SELECT * FROM ${table}`).all().map((r) => ({ ...r }));
  }

  writes(): Logged[] {
    return this.log.filter((l) => l.write);
  }
}

export const fakeSql = new FakeForgeSql();

class Statement {
  params: unknown[] = [];
  constructor(readonly query: string) {}
  bindParams(...args: unknown[]) {
    this.params = args;
    return this;
  }
  async execute() {
    if (fakeSql.hook) await fakeSql.hook(this.query, this.params);
    return fakeSql.execute(this.query, this.params);
  }
}

const migrationRunner = {
  enqueue(name: string, statement: string) {
    if (!fakeSql.enqueued.some((m) => m.name === name)) fakeSql.enqueued.push({ name, statement });
    return migrationRunner;
  },
  getEnqueued() {
    return [...fakeSql.enqueued];
  },
  async list() {
    fakeSql.db.exec('CREATE TABLE IF NOT EXISTS __migrations (id INTEGER PRIMARY KEY, name TEXT UNIQUE, migratedAt INTEGER)');
    return fakeSql.db.prepare('SELECT id, name, migratedAt FROM __migrations ORDER BY id').all() as { id: number; name: string; migratedAt: number }[];
  },
  async run() {
    const done = new Set((await migrationRunner.list()).map((m) => m.name));
    const ran: string[] = [];
    for (const m of fakeSql.enqueued) {
      if (done.has(m.name)) continue;
      fakeSql.execute(m.statement);
      fakeSql.db.prepare('INSERT INTO __migrations (name, migratedAt) VALUES (?, ?)').run(m.name, Date.now());
      ran.push(m.name);
    }
    return ran;
  },
  async initialize() {},
};

const sql = {
  prepare: (q: string) => new Statement(q),
  executeRaw: async (q: string) => fakeSql.execute(q),
  executeDDL: async (q: string) => fakeSql.execute(q),
};

/** The module object that replaces '@forge/sql' in tests. */
export const forgeSqlModule = { sql, default: sql, migrationRunner, errorCodes: {}, ForgeError: Error, ForgeSQLAPIError: FakeSqlError };
