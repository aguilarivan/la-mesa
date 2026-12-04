import { z } from 'zod';
import {
  characterField,
  clipped,
  lenient,
  nonBlank,
  profileField,
} from '../common/schemas.js';

export const turnSchema = z.object({
  profile: profileField,
  phase: z.enum(['apertura', 'repregunta', 'devolución']),
  character: characterField,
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
});

export type TurnInput = z.infer<typeof turnSchema>;
