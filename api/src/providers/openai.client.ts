import { Inject, Injectable } from '@nestjs/common';
import { unavailable, upstreamFailed } from '../common/errors.js';
import { FETCH, type Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import type { ProviderStatus } from './provider.types.js';

const missingKey =
  'Falta OPENAI_API_KEY: cargala en Configuración (⚙) o ejecutá «npm run configurar-voz».';

@Injectable()
export class OpenAiClient {
  constructor(
    private readonly settings: SettingsService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  status(): ProviderStatus {
    return this.settings.current().openai.key
      ? { available: true }
      : { available: false, reason: missingKey };
  }

  async request(
    path: string,
    { timeoutMs, ...init }: RequestInit & { timeoutMs: number },
  ): Promise<Response> {
    const { key, baseUrl } = this.settings.current().openai;
    if (!key) throw unavailable(missingKey);
    let response: Response;
    try {
      response = await this.http(`${baseUrl}${path}`, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string>),
          Authorization: `Bearer ${key}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw upstreamFailed('No se pudo conectar con OpenAI.');
    }
    if (!response.ok) {
      throw upstreamFailed(
        `OpenAI respondió con un error (${response.status}).`,
      );
    }
    return response;
  }
}
