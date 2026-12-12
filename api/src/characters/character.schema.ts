import { z } from 'zod';

/** La ficha de un personaje en web/characters.json. */
export const characterSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string(),
  /** Si enseña antes de preguntar. Los demás te piden que les expliques. */
  teaches: z.boolean(),
  /** Si insulta al estudiante en broma, como parte del personaje. La tarjeta lo avisa. */
  strongLanguage: z.boolean().optional(),
  /** Pregunta de apertura sin IA. {tema} se reemplaza por el tema. */
  ask: z.string(),
  /** Cómo presenta un fragmento de los apuntes en el modo Aprender. */
  teach: z.string(),
  /** Sin IA: frase que precede al fragmento en el modo Aprender. */
  intro: z.string(),
  /** Sin IA: repregunta, con {tema}. Con {termino} si los apuntes tienen uno que faltó. */
  followUp: z.string(),
  followUpTerm: z.string().optional(),
  /** Bolillero, sin IA: cómo le da la palabra, con {numero} y {bolilla}. */
  expose: z.string(),
  /** Bolillero, sin IA: la repregunta sobre un tema que no expuso, con {tema}. */
  omitted: z.string(),
  /** Cómo habla: la IA imita el tono y, sin IA, las muletillas abren sus repreguntas. */
  speech: z.object({
    /** Su manera de hablar: ritmo, registro, actitud. */
    manner: z.string(),
    /** Frases cortas y completas que usa de vez en cuando, como mucho una por intervención. */
    fillers: z.array(z.string()).min(2).max(6),
    /** Lo que nunca diría. */
    avoid: z.array(z.string()).max(5),
    /** Frases de muestra del tono. La IA las imita sin copiarlas. */
    examples: z.array(z.string()).min(1).max(3),
  }),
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
