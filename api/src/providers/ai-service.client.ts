import { Inject, Injectable } from '@nestjs/common';
import { unavailable, upstreamFailed } from '../common/errors.js';
import { FETCH, type Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import type {
  AudioInput,
  ProviderStatus,
  RagIndex,
  RagMatch,
  SpeechAudio,
} from './provider.types.js';

export type LocalEngine =
  'whisper' | 'edge' | 'piper' | 'rag-openai' | 'rag-ollama';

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

export interface RagIndexRequest {
  provider: 'openai' | 'ollama';
  model: string;
  text: string;
}

/**
 * Cliente del servicio en Python (ai-service/): Whisper local, Edge TTS,
 * Piper y la búsqueda en los apuntes con LangChain.
 */
@Injectable()
export class AiServiceClient {
  private cached?: {
    at: number;
    url: string;
    engines: Promise<Record<string, EngineReport> | null>;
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

  async ragIndex(request: RagIndexRequest): Promise<RagIndex> {
    const response = await this.call('/rag/index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      // Con Ollama en CPU, unos apuntes largos tardan en procesarse.
      timeoutMs: 600_000,
    });
    const data = (await response.json()) as Partial<RagIndex>;
    if (typeof data.collection !== 'string') {
      throw upstreamFailed('El servicio local no devolvió el índice.');
    }
    return {
      collection: data.collection,
      chunks: Number(data.chunks) || 0,
      cached: data.cached === true,
    };
  }

  async ragSearch(
    provider: RagIndexRequest['provider'],
    collection: string,
    query: string,
    k: number,
  ): Promise<RagMatch[]> {
    const response = await this.call(`/rag/search/${provider}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collection, query, k }),
      timeoutMs: 30_000,
    });
    const data = (await response.json()) as { results?: unknown };
    if (!Array.isArray(data.results)) {
      throw upstreamFailed('El servicio local no devolvió la búsqueda.');
    }
    return data.results.flatMap((item: Partial<RagMatch>) =>
      typeof item?.text === 'string'
        ? [
            {
              text: item.text,
              chunk: Number(item.chunk) || 0,
              score: Number(item.score) || 0,
            },
          ]
        : [],
    );
  }

  async clearRag(): Promise<void> {
    await this.call('/rag/index', { method: 'DELETE', timeoutMs: 30_000 });
  }

  /** Se pide como mucho cada 3 segundos; los pedidos simultáneos comparten la consulta. */
  private engines(url: string): Promise<Record<string, EngineReport> | null> {
    if (this.cached?.url === url && Date.now() - this.cached.at < 3000) {
      return this.cached.engines;
    }
    const engines = this.http(`${url}/health`, {
      signal: AbortSignal.timeout(1500),
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const data = (await response.json()) as {
          engines?: Record<string, EngineReport>;
        };
        return data.engines ?? {};
      })
      .catch(() => null);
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
