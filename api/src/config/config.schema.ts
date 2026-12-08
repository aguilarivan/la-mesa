import { z } from 'zod';
import { awsRegion } from './settings.service.js';
import { ragIds, sttIds, ttsIds, llmIds } from './profiles.js';

/** Un valor nuevo, `null` para borrarlo u omitido para dejarlo como está. */
const change = <T extends z.ZodType>(value: T) => value.nullable().optional();

const key = (pattern: RegExp, message: string) =>
  change(z.string().trim().regex(pattern, message));

export const configSchema = z.strictObject({
  keys: z
    .strictObject({
      openai: key(
        /^sk-[A-Za-z0-9_-]{12,400}$/,
        'La clave de OpenAI no parece válida: empieza con «sk-».',
      ),
      anthropic: key(
        /^sk-ant-[A-Za-z0-9_-]{12,400}$/,
        'La clave de Anthropic no parece válida: empieza con «sk-ant-».',
      ),
      bedrock: key(
        /^[A-Za-z0-9+/=_.:-]{20,4096}$/,
        'La clave de Amazon Bedrock no parece válida.',
      ),
    })
    .optional(),
  bedrockRegion: change(
    z
      .string()
      .trim()
      .regex(
        awsRegion,
        'La región de AWS no es válida (por ejemplo, us-east-1).',
      ),
  ),
  profile: change(z.string().max(40)),
  /** Los proveedores del perfil «personalizado». `null` lo quita. */
  custom: change(
    z.strictObject({
      stt: z.enum(sttIds),
      llm: z.enum(llmIds),
      tts: z.enum(ttsIds),
      rag: z.enum(ragIds),
    }),
  ),
});

export type ConfigInput = z.infer<typeof configSchema>;
