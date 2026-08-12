import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { userSettings, users } from "@/db/schema";
import { clientIp, conflict, json, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { signupGrant } from "@/lib/credits";
import { signUpSchema } from "@/lib/validation/schemas";

export const POST = route(async (request: Request) => {
  await enforceRateLimit(RATE_LIMITS.signup, clientIp(request));

  const { email, password, name } = signUpSchema.parse(await request.json());

  const existing = await db.query.users.findFirst({
    where: eq(users.email, email),
  });
  if (existing) throw conflict("An account with that email already exists.");

  const passwordHash = await hashPassword(password);

  const user = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({ email, name: name ?? null, passwordHash })
      .returning();

    if (!created) throw conflict("An account with that email already exists.");

    await tx.insert(userSettings).values({ userId: created.id });
    // Creates the balance row and records the welcome grant in the ledger.
    await signupGrant(created.id, tx);
    return created;
  });

  await createSession(user.id, {
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request),
  });

  return json(
    { user: { id: user.id, email: user.email, name: user.name } },
    { status: 201 },
  );
});
