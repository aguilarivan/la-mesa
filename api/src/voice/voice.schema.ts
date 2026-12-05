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
  // En el modo Aprender se lee la explicación junto con la pregunta.
  text: z.string().trim().min(1).max(2400),
});

export type SttQuery = z.infer<typeof sttQuerySchema>;
export type TtsInput = z.infer<typeof ttsSchema>;
