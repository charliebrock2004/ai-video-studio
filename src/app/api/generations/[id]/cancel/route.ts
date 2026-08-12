import { json, requireUser, route } from "@/lib/api/http";
import { getBalance } from "@/lib/credits";
import { cancelGeneration } from "@/lib/generation/service";
import { toGenerationDto } from "@/lib/generation/serialize";

export const POST = route(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;

    const generation = await cancelGeneration(user.id, id);
    const balance = await getBalance(user.id);

    return json({
      generation: toGenerationDto(generation),
      credits: { available: balance.available, reserved: balance.reserved },
    });
  },
);
