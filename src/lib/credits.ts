import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import { paymentRequired } from "@/lib/api/http";
import { PRICING } from "@/lib/domain/pricing";

type Tx = Prisma.TransactionClient | PrismaClient;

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
  const existing = await client.creditBalance.findUnique({ where: { userId } });
  if (existing) return existing;
  return client.creditBalance.create({ data: { userId } });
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
  await client.creditLedgerEntry.create({ data: entry });
}

export async function grantCredits(
  userId: string,
  amount: number,
  reason: string,
  client: Tx = db,
): Promise<void> {
  const balance = await client.creditBalance.upsert({
    where: { userId },
    create: { userId, available: amount, lifetimeIn: amount },
    update: {
      available: { increment: amount },
      lifetimeIn: { increment: amount },
    },
  });
  await record(client, {
    userId,
    kind: "GRANT",
    amount,
    balanceAfter: balance.available,
    reason,
  });
}

export const signupGrant = (userId: string, client: Tx = db) =>
  grantCredits(userId, PRICING.signupGrant, "Welcome credits", client);

/**
 * Move credits from `available` to `reserved`. Runs inside the caller's
 * transaction and re-reads the balance from the database, so a client that lies
 * about its credit total changes nothing.
 */
export async function reserveCredits(
  client: Tx,
  userId: string,
  amount: number,
): Promise<void> {
  const balance = await ensureBalance(userId, client);
  if (balance.available < amount) {
    throw paymentRequired(
      `This generation costs ${amount} credits and you have ${balance.available}.`,
    );
  }
  const updated = await client.creditBalance.update({
    where: { userId },
    data: {
      available: { decrement: amount },
      reserved: { increment: amount },
    },
  });
  await record(client, {
    userId,
    kind: "RESERVE",
    amount: -amount,
    balanceAfter: updated.available,
  });
}

/** Consume a reservation permanently (generation succeeded). */
export async function captureCredits(
  client: Tx,
  userId: string,
  amount: number,
  generationId: string,
): Promise<void> {
  const updated = await client.creditBalance.update({
    where: { userId },
    data: {
      reserved: { decrement: amount },
      lifetimeOut: { increment: amount },
    },
  });
  await record(client, {
    userId,
    kind: "CAPTURE",
    amount: -amount,
    balanceAfter: updated.available,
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
  const updated = await client.creditBalance.update({
    where: { userId },
    data: {
      reserved: { decrement: amount },
      available: { increment: amount },
    },
  });
  await record(client, {
    userId,
    kind: "REFUND",
    amount,
    balanceAfter: updated.available,
    generationId,
    reason,
  });
}
