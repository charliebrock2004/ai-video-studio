import { json, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { db } from "@/lib/db";
import { settingsSchema } from "@/lib/validation/schemas";

export const PATCH = route(async (request: Request) => {
  const user = await requireUser();
  await enforceRateLimit(RATE_LIMITS.mutate, user.id);

  const input = settingsSchema.parse(await request.json());

  const settings = await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...input },
    update: input,
  });

  return json({ settings });
});
