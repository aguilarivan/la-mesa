import { Inject, Injectable } from '@nestjs/common';
import { CharactersService } from '../characters/characters.service.js';
import { badRequest, unavailable, upstreamFailed } from '../common/errors.js';
import { FETCH, type Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import type { LiveContext } from './live.schema.js';
import { examinerInstructions } from './live.service.js';

@Injectable()
export class GeminiLiveService {
  constructor(
    private readonly settings: SettingsService,
    private readonly characters: CharactersService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  private model(liveModel: string): string {
    return `models/${liveModel.replace(/^models\//, '')}`;
  }

  async connect(key: string): Promise<void> {
    // Solo se pide permiso para abrir una llamada. Todavía no se mandan apuntes ni audio.
    await this.issueToken(
      key,
      this.model(this.settings.current().gemini.liveModel),
    );
    this.settings.connectGeminiForSession(key);
  }

  async createSession(input: LiveContext) {
    const { key, liveModel } = this.settings.current().gemini;
    if (!key) throw unavailable('Conectá tu clave de Gemini en «Voz en vivo».');
    const examiner = this.characters.find(input.character);
    if (!examiner) throw badRequest('Ese profe no está en la mesa.');
    const model = this.model(liveModel);
    const setup = {
      model,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: examiner.voice.gemini },
          },
        },
      },
      systemInstruction: {
        parts: [{ text: examinerInstructions(examiner, input) }],
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
        automaticActivityDetection: {
          endOfSpeechSensitivity: 'END_SENSITIVITY_LOW',
          silenceDurationMs: 900,
        },
        turnCoverage: 'TURN_INCLUDES_ONLY_ACTIVITY',
      },
    };

    return { token: await this.issueToken(key, model), setup };
  }

  private async issueToken(key: string, model: string): Promise<string> {
    const now = Date.now();
    let response: Response;
    try {
      response = await this.http(
        'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
        {
          method: 'POST',
          redirect: 'error',
          headers: {
            'x-goog-api-key': key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            uses: 1,
            newSessionExpireTime: new Date(now + 60_000).toISOString(),
            expireTime: new Date(now + 9 * 60_000).toISOString(),
            bidiGenerateContentSetup: { model },
            // Gemini toma del WebSocket los campos que el token no bloquea.
            fieldMask: 'model',
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      throw upstreamFailed(
        'No pude contactar a Gemini Live. Revisá tu conexión y reintentá.',
      );
    }
    if ([400, 401, 403].includes(response.status)) {
      throw upstreamFailed(
        'Gemini rechazó el acceso. Revisá la clave y el proyecto en Google AI Studio.',
      );
    }
    if (response.status === 429) {
      throw unavailable(
        'Tu proyecto de Gemini alcanzó su cuota. Revisá los límites en Google AI Studio.',
      );
    }
    if (!response.ok)
      throw upstreamFailed(
        'Gemini Live no pudo abrir la sesión. Reintentá en un rato.',
      );

    const data = (await response.json().catch(() => null)) as {
      name?: unknown;
    } | null;
    if (
      typeof data?.name !== 'string' ||
      !data.name.startsWith('auth_tokens/') ||
      data.name.length > 2048
    ) {
      throw upstreamFailed('Gemini no devolvió un permiso de sesión válido.');
    }
    return data.name;
  }
}
