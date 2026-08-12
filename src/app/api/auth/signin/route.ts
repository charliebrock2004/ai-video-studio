import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { ApiError, clientIp, json, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { burnPasswordTime, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { ensureBalance } from "@/lib/credits";
import { signInSchema } from "@/lib/validation/schemas";

const INVALID = new ApiError(
  401,
  "That email or password is incorrect.",
  "invalid_credentials",
);

export const POST = route(async (request: Request) => {
  const ip = clientIp(request);
  const { email, password } = signInSchema.parse(await request.json());

  // Limit per-IP and per-account so one attacker cannot lock out everyone, and
  // one account cannot be brute-forced from a botnet.
  await enforceRateLimit(RATE_LIMITS.signin, ip);
  await enforceRateLimit(RATE_LIMITS.signin, `email:${email}`);

  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user) {
    await burnPasswordTime();
    throw INVALID;
  }

  if (!(await verifyPassword(password, user.passwordHash))) throw INVALID;

  await ensureBalance(user.id);
  await createSession(user.id, {
    userAgent: request.headers.get("user-agent"),
    ip,
  });

  return json({ user: { id: user.id, email: user.email, name: user.name } });
});
