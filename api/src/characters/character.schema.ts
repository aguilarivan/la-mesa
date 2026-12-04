import { z } from 'zod';

/** La ficha de un personaje en web/characters.json. */
export const characterSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string(),
  ask: z.string(),
  look: z.object({
    skin: z.string(),
    hair: z.string(),
    cloth: z.string(),
    style: z.string(),
  }),
  voice: z.object({
    browser: z.object({ rate: z.number(), pitch: z.number() }),
    openai: z.object({ voice: z.string(), style: z.string() }),
    edge: z.object({ voice: z.string(), rate: z.string(), pitch: z.string() }),
    piper: z.object({
      lengthScale: z.number().positive(),
      voice: z.string().optional(),
      speaker: z.number().int().nonnegative().optional(),
    }),
  }),
});

export type Character = z.infer<typeof characterSchema>;
