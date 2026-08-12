import { json, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";

import { db } from "@/lib/db";
import { userSettings } from "@/db/schema";
import { settingsSchema } from "@/lib/validation/schemas";

export const PATCH = route(async (request: Request) => {
  const user = await requireUser();
  await enforceRateLimit(RATE_LIMITS.mutate, user.id);

  const input = settingsSchema.parse(await request.json());

  const [settings] = await db
    .insert(userSettings)
    .values({ userId: user.id, ...input })
    .onConflictDoUpdate({ target: userSettings.userId, set: input })
    .returning();

  return json({ settings });
});
