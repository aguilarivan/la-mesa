import { Inject, Injectable } from '@nestjs/common';
import { FETCH, type Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import type { ProviderStatus } from './provider.types.js';

/**
 * Qué modelos tiene descargados Ollama. La lista se pide como mucho cada
 * 3 segundos, los pedidos simultáneos comparten la consulta y sirve para el
 * modelo que piensa y para el de embeddings.
 */
@Injectable()
export class OllamaModels {
  private cached?: {
    at: number;
    url: string;
    names: Promise<string[] | null>;
  };

  constructor(
    private readonly settings: SettingsService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  async status(model: string): Promise<ProviderStatus> {
    const { url } = this.settings.current().ollama;
    const names = await this.installed(url);
    if (!names) {
      return { available: false, reason: `Ollama no responde en ${url}.` };
    }
    const wanted = model.includes(':') ? [model] : [model, `${model}:latest`];
    return names.some((name) => wanted.includes(name))
      ? { available: true }
      : {
          available: false,
          reason: `Falta el modelo: ejecutá «ollama pull ${model}».`,
        };
  }

  private installed(url: string): Promise<string[] | null> {
    if (this.cached?.url === url && Date.now() - this.cached.at < 3000) {
      return this.cached.names;
    }
    const names = this.http(`${url}/api/tags`, {
      signal: AbortSignal.timeout(1500),
    })
      .then(async (response) => {
        const data = (await response.json()) as {
          models?: { name?: string; model?: string }[];
        };
        return (data.models ?? [])
          .flatMap((item) => [item.name, item.model])
          .filter((name): name is string => typeof name === 'string');
      })
      .catch(() => null);
    this.cached = { at: Date.now(), url, names };
    return names;
  }
}
