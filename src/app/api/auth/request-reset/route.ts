import { db } from "@/lib/db";
import { clientIp, json, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";
import { createResetToken } from "@/lib/auth/session";
import { appUrl } from "@/lib/config";
import { sendMail } from "@/lib/mailer";
import { requestResetSchema } from "@/lib/validation/schemas";

const TTL_MS = 30 * 60_000;

export const POST = route(async (request: Request) => {
  await enforceRateLimit(RATE_LIMITS.passwordReset, clientIp(request));

  const { email } = requestResetSchema.parse(await request.json());
  const user = await db.user.findUnique({ where: { email } });

  // Always answer identically so this endpoint cannot enumerate accounts.
  if (user) {
    const { token, tokenHash } = createResetToken();
    await db.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + TTL_MS),
      },
    });

    const base = appUrl();
    await sendMail({
      to: user.email,
      subject: "Reset your Lumen Studio password",
      text: `Open this link to choose a new password. It expires in 30 minutes.\n\n${base}/reset-password?token=${token}\n\nIf you did not request this, you can ignore this email.`,
    });
  }

  return json({
    ok: true,
    message: "If that account exists, a reset link is on its way.",
  });
});
