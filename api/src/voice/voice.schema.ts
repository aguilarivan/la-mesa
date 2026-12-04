import { z } from 'zod';
import { characterField, profileField } from '../common/schemas.js';

export const sttQuerySchema = z.object({
  profile: profileField,
  prompt: z
    .string()
    .optional()
    .transform((value) => value?.slice(0, 300)),
});

export const ttsSchema = z.object({
  profile: profileField,
  character: characterField,
  text: z.string().trim().min(1).max(1500),
});

export type SttQuery = z.infer<typeof sttQuerySchema>;
export type TtsInput = z.infer<typeof ttsSchema>;
