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
 * bolillero: el estudiante saca una bolilla (una unidad), la expone sin
 * interrupciones y la mesa repregunta. Sin ayudas, como rendir.
 */
export const liveModes = ['aprender', 'practicar', 'rendir'] as const;
export type LiveMode = (typeof liveModes)[number];
export const modes = [...liveModes, 'bolillero'] as const;
export type Mode = (typeof modes)[number];
const modeField = z.enum(modes).default('practicar');

/** Exposición: en el bolillero, el estudiante desarrolla la unidad entera. */
export const phases = [
  'apertura',
  'exposición',
  'repregunta',
  'devolución',
] as const;
export type Phase = (typeof phases)[number];

export const verdicts = ['correcta', 'incompleta', 'incorrecta'] as const;
export type Verdict = (typeof verdicts)[number];

export const turnSchema = z.object({
  profile: profileField,
  mode: modeField,
  phase: z.enum(phases),
  character: characterField,
  /**
   * El tema y el fragmento de los apuntes que se enseña o se pregunta. En la
   * exposición del bolillero, el título de la bolilla y la unidad entera.
   */
  topic: clipped(160).default(''),
  passage: clipped(6000).default(''),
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
  /** La respuesta; en la exposición del bolillero, la exposición completa. */
  answer: clipped(6000),
  /** Exposición: los temas de la bolilla, para marcar cuáles desarrolló. */
  program: z
    .array(lenient(160))
    .max(60)
    .default([])
    .transform((items) => items.slice(0, 30)),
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

/**
 * Una pregunta del concurso: cuatro opciones sobre un fragmento de los apuntes.
 * level va de 1 a 10 y previous trae las preguntas ya hechas, para no repetirlas.
 */
export const quizSchema = z.object({
  profile: profileField,
  character: characterField,
  level: z.number().int().min(1).max(10),
  topic: clipped(160).default(''),
  passage: nonBlank(1500),
  notes: nonBlank(14_000),
  previous: z
    .array(lenient(450))
    .max(20)
    .default([])
    .transform((items) => items.slice(-10)),
});

export type QuizInput = z.infer<typeof quizSchema>;
