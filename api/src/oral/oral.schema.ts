import { z } from 'zod';
import {
  characterField,
  clipped,
  lenient,
  nonBlank,
  profileField,
} from '../common/schemas.js';

/**
 * aprender: el personaje presenta un fragmento y pregunta sobre él.
 * practicar: preguntas y repreguntas con pistas.
 * rendir: examen sin ayudas, con la devolución al final.
 */
export const modes = ['aprender', 'practicar', 'rendir'] as const;
export type Mode = (typeof modes)[number];
const modeField = z.enum(modes).default('practicar');

export const phases = ['apertura', 'repregunta', 'devolución'] as const;
export type Phase = (typeof phases)[number];

export const verdicts = ['correcta', 'incompleta', 'incorrecta'] as const;
export type Verdict = (typeof verdicts)[number];

export const turnSchema = z.object({
  profile: profileField,
  mode: modeField,
  phase: z.enum(phases),
  character: characterField,
  /** El tema y el fragmento de los apuntes que se enseña o se pregunta. */
  topic: clipped(160).default(''),
  passage: clipped(1500).default(''),
  notes: nonBlank(14_000),
  history: z
    .array(
      z.object({
        teacher: lenient(80),
        question: lenient(450),
        answer: lenient(2000),
      }),
    )
    .max(50)
    .transform((items) => items.slice(-8)),
  question: clipped(450),
  answer: clipped(2500),
  /** Los apuntes indexados con /rag/index. Sin colección, se usa `notes`. */
  collection: z
    .string()
    .regex(/^[0-9a-f]{24}$/)
    .optional()
    .catch(undefined),
});

export type TurnInput = z.infer<typeof turnSchema>;

export const summarySchema = z.object({
  profile: profileField,
  mode: modeField,
  items: z
    .array(
      z.object({
        character: characterField,
        topic: lenient(160),
        question: lenient(450),
        answer: lenient(2000),
        verdict: z.enum([...verdicts, 'sin respuesta']).catch('sin respuesta'),
        missing: lenient(200),
      }),
    )
    .min(1)
    .max(30),
});

export type SummaryInput = z.infer<typeof summarySchema>;
