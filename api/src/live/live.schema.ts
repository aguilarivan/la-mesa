import { z } from 'zod';
import { characterField, lenient, nonBlank } from '../common/schemas.js';
import { liveModes } from '../oral/oral.schema.js';

export const liveContextSchema = z.object({
  character: characterField,
  /** El bolillero se rinde por texto: la voz en vivo no lo admite. */
  mode: z.enum(liveModes).default('practicar'),
  notes: nonBlank(48_000),
  history: z
    .array(z.object({ speaker: lenient(60), text: lenient(600) }))
    .max(100)
    .transform((items) => items.slice(-16)),
});

export const liveSchema = liveContextSchema.extend({
  sdp: z
    .string()
    .max(24_000)
    .regex(/^v=0\r?\n/),
});

export type LiveContext = z.infer<typeof liveContextSchema>;
export type LiveInput = z.infer<typeof liveSchema>;

export const geminiConnectSchema = z.object({
  key: z
    .string()
    .max(4096)
    .transform((pasted) => {
      const value = pasted
        .replace(/[\u200B-\u200F\u2060\uFEFF]/g, '')
        .trim()
        .replace(/^(?:export\s+)?(?:GOOGLE|GEMINI)_API_KEY\s*=\s*/, '');
      const quoted = value.match(/^(["'`])([^\r\n]*)\1$/);
      return quoted ? quoted[2].trim() : value;
    })
    .pipe(
      // La clave es un token opaco. Google verifica su validez.
      z
        .string()
        .min(12)
        .max(2048)
        .regex(/^[A-Za-z0-9._~+/-]+={0,2}$/),
    ),
});
