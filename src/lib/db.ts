import { PrismaClient } from "@prisma/client";
import { databaseUrl } from "@/lib/config";

// Next.js dev-mode hot reload re-evaluates modules; without this cache we would
// leak a new pool on every reload.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * The connection string is resolved through `config.databaseUrl()` rather than
 * being read straight from the datasource block, so that Netlify's Neon
 * extension variable (NETLIFY_DATABASE_URL) works, and so a missing value
 * raises a ConfigurationError naming the variable instead of a raw Prisma
 * validation error.
 *
 * Resolution is lazy: importing this module during `next build` must not throw
 * when no database is configured yet.
 */
function createClient(): PrismaClient {
  return new PrismaClient({
    datasources: { db: { url: databaseUrl() } },
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

let client: PrismaClient | null = null;

function getClient(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;
  if (!client) {
    client = createClient();
    if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = client;
  }
  return client;
}

/**
 * Proxy so that `db.user.findMany()` resolves the client on first property
 * access. Callers keep the original `db.*` API; nothing else changed.
 */
export const db = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    const value = Reflect.get(getClient(), property, receiver);
    return typeof value === "function" ? value.bind(getClient()) : value;
  },
});
