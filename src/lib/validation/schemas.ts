import { z } from "zod";
import {
  ASPECT_RATIOS,
  CAMERA_MOVES,
  DURATIONS,
  GENERATION_STATUSES,
  MODEL_TIERS,
  RESOLUTIONS,
  STYLES,
} from "@/lib/domain/options";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(254);

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "That password is too long.");

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(80).optional(),
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const requestResetSchema = z.object({ email: emailSchema });

export const performResetSchema = z.object({
  token: z.string().min(10).max(200),
  password: passwordSchema,
});

export const updateAccountSchema = z.object({
  name: z.string().trim().min(1).max(80).nullish(),
  currentPassword: z.string().max(200).optional(),
  newPassword: passwordSchema.optional(),
});

export const settingsSchema = z.object({
  defaultProvider: z.string().max(40).nullish(),
  defaultModel: z.enum(MODEL_TIERS).optional(),
  defaultAspectRatio: z.enum(ASPECT_RATIOS).optional(),
  defaultDuration: z
    .number()
    .int()
    .refine((v): v is (typeof DURATIONS)[number] =>
      (DURATIONS as readonly number[]).includes(v),
    )
    .optional(),
  defaultResolution: z.enum(RESOLUTIONS).optional(),
  defaultStyle: z.enum(STYLES).optional(),
  defaultCamera: z.enum(CAMERA_MOVES).optional(),
  autoplayPreviews: z.boolean().optional(),
  reduceMotion: z.boolean().optional(),
});

export const createGenerationSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(3, "Describe the video you want to create.")
    .max(2000, "Keep the prompt under 2000 characters."),
  negativePrompt: z.string().trim().max(1000).nullish(),
  model: z.enum(MODEL_TIERS),
  aspectRatio: z.enum(ASPECT_RATIOS),
  duration: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  resolution: z.enum(RESOLUTIONS),
  style: z.enum(STYLES),
  cameraMovement: z.enum(CAMERA_MOVES),
  /** Storage key of a previously uploaded reference image. */
  inputImage: z.string().max(400).nullish(),
  seed: z.number().int().min(0).max(2_147_483_647).nullish(),
  /** Explicit provider override; falls back to the server default. */
  provider: z.string().max(40).nullish(),
  parentId: z.string().max(40).nullish(),
  derivedAs: z.enum(["REMIX", "VARIATION"]).nullish(),
});

export type CreateGenerationInput = z.infer<typeof createGenerationSchema>;

export const listGenerationsSchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(GENERATION_STATUSES).optional(),
  model: z.enum(MODEL_TIERS).optional(),
  aspectRatio: z.enum(ASPECT_RATIOS).optional(),
  favorites: z.coerce.boolean().optional(),
  since: z.enum(["24h", "7d", "30d", "all"]).optional(),
  sort: z.enum(["newest", "oldest"]).optional(),
  cursor: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
});
