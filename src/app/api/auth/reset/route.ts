import { db } from "@/lib/db";
import { badRequest, clientIp, json, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { hashPassword } from "@/lib/auth/password";
import { destroyAllSessions, hashToken } from "@/lib/auth/session";
import { performResetSchema } from "@/lib/validation/schemas";

export const POST = route(async (request: Request) => {
  await enforceRateLimit(RATE_LIMITS.passwordReset, clientIp(request));

  const { token, password } = performResetSchema.parse(await request.json());

  const record = await db.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });

  if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
    throw badRequest("That reset link is invalid or has expired.");
  }

  await db.$transaction([
    db.user.update({
      where: { id: record.userId },
      data: { passwordHash: await hashPassword(password) },
    }),
    db.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
  ]);

  // A reset means "I may have been compromised" — drop every existing session.
  await destroyAllSessions(record.userId);

  return json({ ok: true });
});
