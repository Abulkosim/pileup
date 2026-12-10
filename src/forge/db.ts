// Thin layer over Forge SQL (TiDB, MySQL dialect). One statement per call; values come back JSON-decoded.
import { sql, type UpdateQueryResponse } from '@forge/sql';

export async function select<T>(query: string, ...params: unknown[]): Promise<T[]> {
  const res = await sql.prepare<T>(query).bindParams(...params).execute();
  return res.rows as T[];
}

/** Runs a DML statement and returns MySQL's affected-rows count (changed rows for UPDATE). */
export async function exec(query: string, ...params: unknown[]): Promise<number> {
  const res = await sql.prepare<UpdateQueryResponse>(query).bindParams(...params).execute();
  return (res.rows as UpdateQueryResponse).affectedRows ?? 0;
}

/** `?, ?, ?` for an IN list. Callers must not pass an empty list. */
export const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** True when the error means the schema is not there yet (fresh install, migration still queued). */
export function isMissingTable(e: unknown): boolean {
  const m = String((e as { message?: string })?.message ?? e);
  return /doesn't exist|no such table|Unknown table/i.test(m);
}
