import { Injectable } from '@nestjs/common';
import type { Character } from '../characters/character.schema.js';
import { upstreamFailed } from '../common/errors.js';
import { SettingsService } from '../config/settings.service.js';
import { OpenAiClient } from './openai.client.js';
import type {
  AudioInput,
  JsonRequest,
  LlmProvider,
  SpeechAudio,
  SttProvider,
  TtsProvider,
} from './provider.types.js';

const extensions: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

/** OpenAI deduce el formato por la extensión del archivo. */
export const extensionFor = (mimeType: string) =>
  extensions[mimeType.split(';')[0].trim().toLowerCase()] ?? 'webm';

@Injectable()
export class OpenAiSttProvider implements SttProvider {
  readonly id = 'openai' as const;
  readonly label = 'Whisper de OpenAI';
  readonly sendsTo = 'OpenAI';

  constructor(
    private readonly openai: OpenAiClient,
    private readonly settings: SettingsService,
  ) {}

  async status() {
    return this.openai.status();
  }

  async transcribe({ audio, mimeType, prompt }: AudioInput): Promise<string> {
    const form = new FormData();
    form.set(
      'file',
      new Blob([new Uint8Array(audio)], { type: mimeType }),
      `respuesta.${extensionFor(mimeType)}`,
    );
    form.set('model', this.settings.current().openai.sttModel);
    form.set('language', 'es');
    if (prompt) form.set('prompt', prompt);
    const response = await this.openai.request('/audio/transcriptions', {
      method: 'POST',
      body: form,
      timeoutMs: 60_000,
    });
    const data = (await response.json()) as { text?: unknown };
    if (typeof data.text !== 'string') {
      throw upstreamFailed('OpenAI no devolvió la transcripción.');
    }
    return data.text.trim();
  }
}

@Injectable()
export class OpenAiLlmProvider implements LlmProvider {
  readonly id = 'openai' as const;
  readonly label = 'OpenAI';
  readonly sendsTo = 'OpenAI';

  constructor(
    private readonly openai: OpenAiClient,
    private readonly settings: SettingsService,
  ) {}

  async status() {
    return this.openai.status();
  }

  async generateJson(request: JsonRequest): Promise<unknown> {
    const response = await this.openai.request('/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeoutMs: 20_000,
      body: JSON.stringify({
        model: this.settings.current().openai.chatModel,
        messages: [
          { role: 'developer', content: request.system },
          { role: 'user', content: request.user },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: request.schemaName,
            strict: true,
            schema: request.schema,
          },
        },
        max_completion_tokens: request.maxTokens,
      }),
    });
    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return JSON.parse(data.choices?.[0]?.message?.content || '{}');
  }
}

@Injectable()
export class OpenAiTtsProvider implements TtsProvider {
  readonly id = 'openai' as const;
  readonly label = 'Voces de OpenAI';
  readonly sendsTo = 'OpenAI';

  constructor(
    private readonly openai: OpenAiClient,
    private readonly settings: SettingsService,
  ) {}

  async status() {
    return this.openai.status();
  }

  async synthesize(text: string, character: Character): Promise<SpeechAudio> {
    const model = this.settings.current().openai.ttsModel;
    const { voice, style } = character.voice.openai;
    const body: Record<string, unknown> = {
      model,
      voice,
      input: text,
      response_format: 'mp3',
    };
    // Los modelos tts-1 no aceptan indicaciones de estilo.
    if (!model.startsWith('tts-1')) {
      body.instructions = `Hablá en español rioplatense, con voseo. ${style}`;
    }
    const response = await this.openai.request('/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      timeoutMs: 30_000,
    });
    return {
      audio: Buffer.from(await response.arrayBuffer()),
      mimeType: 'audio/mpeg',
    };
  }
}
