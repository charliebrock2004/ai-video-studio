import { db } from "@/lib/db";
import { clientIp, conflict, json, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { signupGrant } from "@/lib/credits";
import { signUpSchema } from "@/lib/validation/schemas";

export const POST = route(async (request: Request) => {
  await enforceRateLimit(RATE_LIMITS.signup, clientIp(request));

  const { email, password, name } = signUpSchema.parse(await request.json());

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) throw conflict("An account with that email already exists.");

  const user = await db.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        name: name ?? null,
        passwordHash: await hashPassword(password),
        settings: { create: {} },
        creditBalance: { create: {} },
      },
    });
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
