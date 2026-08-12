import { eq, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db";
import { creditBalances, creditLedgerEntries } from "@/db/schema";
import { paymentRequired } from "@/lib/api/http";
import { PRICING } from "@/lib/domain/pricing";

export interface Balance {
  available: number;
  reserved: number;
  lifetimeIn: number;
  lifetimeOut: number;
}

export async function ensureBalance(
  userId: string,
  client: Tx = db,
): Promise<Balance> {
  const [existing] = await client
    .select()
    .from(creditBalances)
    .where(eq(creditBalances.userId, userId))
    .limit(1);
  if (existing) return existing;

  // Concurrent first-touch is possible (two requests for a new account), so the
  // insert ignores a duplicate and re-reads rather than failing.
  const [created] = await client
    .insert(creditBalances)
    .values({ userId })
    .onConflictDoNothing({ target: creditBalances.userId })
    .returning();
  if (created) return created;

  const [row] = await client
    .select()
    .from(creditBalances)
    .where(eq(creditBalances.userId, userId))
    .limit(1);
  if (!row) throw new Error("Could not create a credit balance for this user.");
  return row;
}

export async function getBalance(userId: string): Promise<Balance> {
  return ensureBalance(userId);
}

async function record(
  client: Tx,
  entry: {
    userId: string;
    kind: "GRANT" | "RESERVE" | "CAPTURE" | "REFUND" | "ADJUST";
    amount: number;
    balanceAfter: number;
    generationId?: string;
    reason?: string;
  },
): Promise<void> {
  await client.insert(creditLedgerEntries).values(entry);
}

export async function grantCredits(
  userId: string,
  amount: number,
  reason: string,
  client: Tx = db,
): Promise<void> {
  await ensureBalance(userId, client);

  const [balance] = await client
    .update(creditBalances)
    .set({
      available: sql`${creditBalances.available} + ${amount}`,
      lifetimeIn: sql`${creditBalances.lifetimeIn} + ${amount}`,
    })
    .where(eq(creditBalances.userId, userId))
    .returning();

  await record(client, {
    userId,
    kind: "GRANT",
    amount,
    balanceAfter: balance?.available ?? 0,
    reason,
  });
}

export const signupGrant = (userId: string, client: Tx = db) =>
  grantCredits(userId, PRICING.signupGrant, "Welcome credits", client);

/**
 * Move credits from `available` to `reserved`.
 *
 * Runs inside the caller's transaction and re-reads the balance from the
 * database, so a client that lies about its credit total changes nothing. The
 * conditional WHERE means two concurrent reservations cannot both succeed on
 * the same credits — the second updates zero rows and is rejected.
 */
export async function reserveCredits(
  client: Tx,
  userId: string,
  amount: number,
): Promise<void> {
  await ensureBalance(userId, client);

  const updated = await client
    .update(creditBalances)
    .set({
      available: sql`${creditBalances.available} - ${amount}`,
      reserved: sql`${creditBalances.reserved} + ${amount}`,
    })
    .where(
      sql`${creditBalances.userId} = ${userId} AND ${creditBalances.available} >= ${amount}`,
    )
    .returning();

  const balance = updated[0];
  if (!balance) {
    const current = await ensureBalance(userId, client);
    throw paymentRequired(
      `This generation costs ${amount} credits and you have ${current.available}.`,
    );
  }

  await record(client, {
    userId,
    kind: "RESERVE",
    amount: -amount,
    balanceAfter: balance.available,
  });
}

/** Consume a reservation permanently (generation succeeded). */
export async function captureCredits(
  client: Tx,
  userId: string,
  amount: number,
  generationId: string,
): Promise<void> {
  const [updated] = await client
    .update(creditBalances)
    .set({
      reserved: sql`${creditBalances.reserved} - ${amount}`,
      lifetimeOut: sql`${creditBalances.lifetimeOut} + ${amount}`,
    })
    .where(eq(creditBalances.userId, userId))
    .returning();

  await record(client, {
    userId,
    kind: "CAPTURE",
    amount: -amount,
    balanceAfter: updated?.available ?? 0,
    generationId,
    reason: "Generation completed",
  });
}

/** Return a reservation to the user (generation failed or was cancelled). */
export async function refundCredits(
  client: Tx,
  userId: string,
  amount: number,
  generationId: string,
  reason: string,
): Promise<void> {
  const [updated] = await client
    .update(creditBalances)
    .set({
      reserved: sql`${creditBalances.reserved} - ${amount}`,
      available: sql`${creditBalances.available} + ${amount}`,
    })
    .where(eq(creditBalances.userId, userId))
    .returning();

  await record(client, {
    userId,
    kind: "REFUND",
    amount,
    balanceAfter: updated?.available ?? 0,
    generationId,
    reason,
  });
}
