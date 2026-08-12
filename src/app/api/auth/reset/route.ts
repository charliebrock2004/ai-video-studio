import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { passwordResetTokens, users } from "@/db/schema";
import { badRequest, clientIp, json, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { hashPassword } from "@/lib/auth/password";
import { destroyAllSessions, hashToken } from "@/lib/auth/session";
import { performResetSchema } from "@/lib/validation/schemas";

export const POST = route(async (request: Request) => {
  await enforceRateLimit(RATE_LIMITS.passwordReset, clientIp(request));

  const { token, password } = performResetSchema.parse(await request.json());

  const record = await db.query.passwordResetTokens.findFirst({
    where: eq(passwordResetTokens.tokenHash, hashToken(token)),
  });

  if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
    throw badRequest("That reset link is invalid or has expired.");
  }

  const passwordHash = await hashPassword(password);

  // Both writes must land together: a consumed token with an unchanged
  // password would lock the user out of their own reset link.
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, record.userId));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, record.id));
  });

  // A reset means "I may have been compromised" — drop every existing session.
  await destroyAllSessions(record.userId);

  return json({ ok: true });
});
