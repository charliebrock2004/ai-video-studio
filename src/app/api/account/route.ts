import { badRequest, json, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { updateAccountSchema } from "@/lib/validation/schemas";

export const PATCH = route(async (request: Request) => {
  const sessionUser = await requireUser();
  await enforceRateLimit(RATE_LIMITS.mutate, sessionUser.id);

  const input = updateAccountSchema.parse(await request.json());
  const data: { name?: string | null; passwordHash?: string } = {};

  if (input.name !== undefined) data.name = input.name ?? null;

  if (input.newPassword) {
    // Changing a password always requires proving you know the current one,
    // even though the session is already authenticated.
    if (!input.currentPassword) {
      throw badRequest("Enter your current password to set a new one.");
    }
    const user = await db.user.findUnique({ where: { id: sessionUser.id } });
    if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw badRequest("Your current password is incorrect.");
    }
    data.passwordHash = await hashPassword(input.newPassword);
  }

  if (Object.keys(data).length === 0) {
    throw badRequest("Nothing to update.");
  }

  const updated = await db.user.update({
    where: { id: sessionUser.id },
    data,
    select: { id: true, email: true, name: true },
  });

  return json({ user: updated });
});
