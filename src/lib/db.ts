import { getDatabase } from "@netlify/database";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * `@netlify/database` bundles its own copy of the `pg` types. They are
 * structurally the same driver, but TypeScript treats the two declarations as
 * distinct, so the handles are re-typed against the project's `pg` types at
 * this single boundary rather than at every call site.
 */

export { schema };

/**
 * Database access via Netlify Database + Drizzle.
 *
 * `getDatabase()` resolves the connection for the current environment on its
 * own — production uses the main database, and every deploy preview gets an
 * isolated branch. There is no DATABASE_URL to supply or manage.
 *
 * Resolution is lazy so that importing this module during `next build` never
 * requires a live database: the connection is only opened on first query.
 */
export type Database = NodePgDatabase<typeof schema>;

/** A transaction handle, or the root database when not inside one. */
export type Tx = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as {
  lumenDb?: Database;
};

function createClient(): Database {
  // The Netlify driver exposes a pg.Pool, which is exactly what Drizzle's
  // node-postgres adapter expects — so pooling, branch selection and
  // credentials all stay the platform's responsibility.
  const { pool } = getDatabase();
  return drizzle(pool as unknown as Pool, { schema });
}

function getClient(): Database {
  if (!globalForDb.lumenDb) globalForDb.lumenDb = createClient();
  return globalForDb.lumenDb;
}

/**
 * Proxy so the client is constructed on first property access rather than at
 * import time. Call sites use `db.query.*`, `db.select()`, `db.transaction()`
 * exactly as with a normal Drizzle instance.
 */
export const db = new Proxy({} as Database, {
  get(_target, property, receiver) {
    const client = getClient();
    const value = Reflect.get(client, property, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
