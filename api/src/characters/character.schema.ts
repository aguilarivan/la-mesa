import { z } from 'zod';

/** La ficha de un personaje en web/characters.json. */
export const characterSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string(),
  /** Si enseña antes de preguntar. Los demás te piden que les expliques. */
  teaches: z.boolean(),
  /** Pregunta de apertura sin IA. {tema} se reemplaza por el tema. */
  ask: z.string(),
  /** Cómo presenta un fragmento de los apuntes en el modo Aprender. */
  teach: z.string(),
  /** Sin IA: frase que precede al fragmento en el modo Aprender. */
  intro: z.string(),
  /** Sin IA: repregunta, con {tema}. Con {termino} si los apuntes tienen uno que faltó. */
  followUp: z.string(),
  followUpTerm: z.string().optional(),
  /** Qué mira este personaje al evaluar una respuesta. */
  rubric: z.array(z.string()).min(1).max(5),
  look: z.object({
    skin: z.string(),
    hair: z.string(),
    cloth: z.string(),
    style: z.string(),
  }),
  voice: z.object({
    browser: z.object({ rate: z.number(), pitch: z.number() }),
    openai: z.object({ voice: z.string(), style: z.string() }),
    gemini: z.string(),
    edge: z.object({ voice: z.string(), rate: z.string(), pitch: z.string() }),
    piper: z.object({
      lengthScale: z.number().positive(),
      voice: z.string().optional(),
      speaker: z.number().int().nonnegative().optional(),
    }),
  }),
});

export type Character = z.infer<typeof characterSchema>;
