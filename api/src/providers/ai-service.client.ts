import { Inject, Injectable } from '@nestjs/common';
import { unavailable, upstreamFailed } from '../common/errors.js';
import { FETCH, type Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import type {
  AudioInput,
  ProviderStatus,
  SpeechAudio,
} from './provider.types.js';

export type LocalEngine = 'whisper' | 'edge' | 'piper';

interface EngineReport {
  available?: boolean;
  reason?: string;
}

export interface LocalSpeechRequest {
  engine: 'edge' | 'piper';
  text: string;
  voice?: string;
  rate?: string;
  pitch?: string;
  length_scale?: number;
  speaker?: number;
}

/** Cliente del servicio en Python (ai-service/): Whisper local, Edge TTS y Piper. */
@Injectable()
export class AiServiceClient {
  private cached?: {
    at: number;
    url: string;
    engines: Record<string, EngineReport> | null;
  };

  constructor(
    private readonly settings: SettingsService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  private notRunning(url: string) {
    return `El servicio local no responde en ${url}. Inicialo con «npm run ai».`;
  }

  async engineStatus(engine: LocalEngine): Promise<ProviderStatus> {
    const { url } = this.settings.current().aiService;
    const engines = await this.engines(url);
    if (!engines) return { available: false, reason: this.notRunning(url) };
    const report = engines[engine];
    return report?.available
      ? { available: true }
      : {
          available: false,
          reason: report?.reason ?? 'El motor no está instalado.',
        };
  }

  async transcribe({ audio, mimeType, prompt }: AudioInput): Promise<string> {
    const query = new URLSearchParams({ language: 'es' });
    if (prompt) query.set('prompt', prompt);
    const response = await this.call(`/stt?${query}`, {
      method: 'POST',
      headers: { 'Content-Type': mimeType },
      body: new Uint8Array(audio),
      // La primera transcripción descarga el modelo de Whisper.
      timeoutMs: 300_000,
    });
    const data = (await response.json()) as { text?: unknown };
    if (typeof data.text !== 'string') {
      throw upstreamFailed('El servicio local no devolvió la transcripción.');
    }
    return data.text.trim();
  }

  async synthesize(request: LocalSpeechRequest): Promise<SpeechAudio> {
    const response = await this.call('/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      timeoutMs: 60_000,
    });
    const mimeType =
      response.headers.get('content-type')?.split(';')[0] ?? 'audio/mpeg';
    return { audio: Buffer.from(await response.arrayBuffer()), mimeType };
  }

  private async engines(url: string) {
    if (this.cached?.url === url && Date.now() - this.cached.at < 3000) {
      return this.cached.engines;
    }
    let engines: Record<string, EngineReport> | null = null;
    try {
      const response = await this.http(`${url}/health`, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) {
        const data = (await response.json()) as {
          engines?: Record<string, EngineReport>;
        };
        engines = data.engines ?? {};
      }
    } catch {
      engines = null;
    }
    this.cached = { at: Date.now(), url, engines };
    return engines;
  }

  private async call(
    path: string,
    { timeoutMs, ...init }: RequestInit & { timeoutMs: number },
  ): Promise<Response> {
    const { url } = this.settings.current().aiService;
    let response: Response;
    try {
      response = await this.http(`${url}${path}`, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw unavailable(this.notRunning(url));
    }
    if (!response.ok) {
      // FastAPI responde los errores como { detail }.
      const body = (await response.json().catch(() => null)) as {
        detail?: unknown;
      } | null;
      const message =
        typeof body?.detail === 'string'
          ? body.detail
          : `El servicio local respondió con un error (${response.status}).`;
      // 503: falta un motor, una voz o un modelo. Otro código: el motor falló.
      throw response.status === 503
        ? unavailable(message)
        : upstreamFailed(message);
    }
    return response;
  }
}
