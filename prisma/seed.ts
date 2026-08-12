/**
 * Development seed: creates a demo account so the app is usable immediately.
 * It seeds no generations — a fake "completed" row would be indistinguishable
 * from a real one, and this app never shows a video it did not actually get
 * from a provider.
 *
 * Run with: npm run db:seed
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

const EMAIL = process.env.SEED_EMAIL ?? "demo@lumen.studio";
const PASSWORD = process.env.SEED_PASSWORD ?? "demo-password-123";
const GRANT = Number(process.env.CREDITS_SIGNUP_GRANT ?? 120);

async function main() {
  const existing = await db.user.findUnique({ where: { email: EMAIL } });
  if (existing) {
    console.log(`Seed account already exists: ${EMAIL}`);
    return;
  }

  const user = await db.user.create({
    data: {
      email: EMAIL,
      name: "Demo",
      passwordHash: await bcrypt.hash(PASSWORD, 12),
      settings: { create: {} },
      creditBalance: {
        create: { available: GRANT, lifetimeIn: GRANT },
      },
    },
  });

  await db.creditLedgerEntry.create({
    data: {
      userId: user.id,
      kind: "GRANT",
      amount: GRANT,
      balanceAfter: GRANT,
      reason: "Seed grant",
    },
  });

  console.log(`Created seed account:\n  email:    ${EMAIL}\n  password: ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
