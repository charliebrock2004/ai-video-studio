/**
 * Development seed: creates a demo account so the app is usable immediately.
 *
 * It seeds no generations — a fake "completed" row would be indistinguishable
 * from a real one, and this app never shows a video it did not actually get
 * from a provider.
 *
 * Run against the local Netlify Database with: npm run db:seed
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { creditBalances, creditLedgerEntries, userSettings, users } from "@/db/schema";

const EMAIL = process.env.SEED_EMAIL ?? "demo@lumen.studio";
const PASSWORD = process.env.SEED_PASSWORD ?? "demo-password-123";
const GRANT = Number(process.env.CREDITS_SIGNUP_GRANT ?? 120);

async function main() {
  const existing = await db.query.users.findFirst({
    where: eq(users.email, EMAIL),
  });
  if (existing) {
    console.log(`Seed account already exists: ${EMAIL}`);
    return;
  }

  await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email: EMAIL,
        name: "Demo",
        passwordHash: await bcrypt.hash(PASSWORD, 12),
      })
      .returning();

    if (!user) throw new Error("Could not create the seed user.");

    await tx.insert(userSettings).values({ userId: user.id });
    await tx.insert(creditBalances).values({
      userId: user.id,
      available: GRANT,
      lifetimeIn: GRANT,
    });
    await tx.insert(creditLedgerEntries).values({
      userId: user.id,
      kind: "GRANT",
      amount: GRANT,
      balanceAfter: GRANT,
      reason: "Seed grant",
    });
  });

  console.log(
    `Created seed account:\n  email:    ${EMAIL}\n  password: ${PASSWORD}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .then(() => process.exit(0));
