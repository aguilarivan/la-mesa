import { Body, Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import { badRequest } from '../common/errors.js';
import { configSchema } from './config.schema.js';
import { EnvFileService } from './env-file.service.js';
import {
  availableProfiles,
  llmIds,
  presets,
  ragIds,
  sttIds,
  ttsIds,
} from './profiles.js';
import { SettingsService } from './settings.service.js';

const keyNames = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  bedrock: 'AWS_BEARER_TOKEN_BEDROCK',
} as const;

const customNames = {
  stt: 'STT_PROVIDER',
  llm: 'LLM_PROVIDER',
  tts: 'TTS_PROVIDER',
  rag: 'RAG_PROVIDER',
} as const;

/**
 * Configuración desde la interfaz: guarda claves y perfiles en el `.env`,
 * que se relee en cada pedido. Nunca devuelve el valor de una clave.
 */
@Controller('config')
export class ConfigController {
  constructor(
    private readonly settings: SettingsService,
    private readonly envFile: EnvFileService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    const settings = this.settings.current();
    const configured = {
      openai: settings.openai.key,
      anthropic: settings.anthropic.key,
      bedrock: settings.bedrock.token,
    };
    const keys = Object.fromEntries(
      Object.entries(keyNames).map(([id, name]) => [
        id,
        {
          configured: Boolean(configured[id as keyof typeof configured]),
          fromSystem: this.settings.fromSystem(name),
        },
      ]),
    );
    const { stt, llm, tts, rag } = settings.custom;
    return {
      keys,
      bedrockRegion: settings.bedrock.region,
      profile: settings.profile ?? null,
      custom:
        stt || llm || tts || rag ? availableProfiles(settings).at(-1) : null,
      options: { stt: sttIds, llm: llmIds, tts: ttsIds, rag: ragIds },
    };
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async update(@Body() body: unknown) {
    const parsed = configSchema.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        parsed.error.issues.find((issue) => issue.code === 'invalid_format')
          ?.message,
      );
    }
    const input = parsed.data;
    const changes: Record<string, string | null> = {};
    for (const [id, name] of Object.entries(keyNames)) {
      const value = input.keys?.[id as keyof typeof keyNames];
      if (value === undefined) continue;
      if (this.settings.fromSystem(name)) {
        throw badRequest('Esa clave se controla desde el entorno del servidor.');
      }
      changes[name] = value || null;
    }
    if (input.bedrockRegion !== undefined) {
      changes.BEDROCK_REGION = input.bedrockRegion;
    }
    if (input.custom !== undefined) {
      for (const [piece, name] of Object.entries(customNames)) {
        changes[name] =
          input.custom?.[piece as keyof typeof customNames] ?? null;
      }
    }
    if (input.profile !== undefined) {
      const hasCustom =
        input.custom !== undefined
          ? input.custom !== null
          : Object.values(this.settings.current().custom).some(Boolean);
      const known = [
        ...presets.map((profile) => profile.id),
        ...(hasCustom ? ['personalizado'] : []),
      ];
      if (input.profile !== null && !known.includes(input.profile)) {
        throw badRequest('Ese perfil no existe.');
      }
      changes.PROFILE = input.profile;
    }
    if (Object.keys(changes).length) await this.envFile.update(changes);
    return this.read();
  }
}
