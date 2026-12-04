import { Inject, Injectable } from '@nestjs/common';
import { upstreamFailed } from '../common/errors.js';
import { FETCH, type Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import type {
  JsonRequest,
  LlmProvider,
  ProviderStatus,
} from './provider.types.js';

/** LLM local con Ollama. Usa la API nativa, que acepta un JSON Schema en `format`. */
@Injectable()
export class OllamaLlmProvider implements LlmProvider {
  readonly id = 'ollama' as const;
  readonly label = 'Ollama (local)';
  private cached?: { at: number; key: string; status: ProviderStatus };

  constructor(
    private readonly settings: SettingsService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  async status(): Promise<ProviderStatus> {
    const { url, model } = this.settings.current().ollama;
    const key = `${url} ${model}`;
    if (this.cached?.key === key && Date.now() - this.cached.at < 3000) {
      return this.cached.status;
    }
    let status: ProviderStatus;
    try {
      const response = await this.http(`${url}/api/tags`, {
        signal: AbortSignal.timeout(1500),
      });
      const data = (await response.json()) as {
        models?: { name?: string; model?: string }[];
      };
      const installed = (data.models ?? []).flatMap((item) => [
        item.name,
        item.model,
      ]);
      const wanted = model.includes(':') ? [model] : [model, `${model}:latest`];
      status = installed.some((name) => name && wanted.includes(name))
        ? { available: true }
        : {
            available: false,
            reason: `Falta el modelo: ejecutá «ollama pull ${model}».`,
          };
    } catch {
      status = { available: false, reason: `Ollama no responde en ${url}.` };
    }
    this.cached = { at: Date.now(), key, status };
    return status;
  }

  async generateJson(request: JsonRequest): Promise<unknown> {
    const { url, model } = this.settings.current().ollama;
    let response: Response;
    try {
      response = await this.http(`${url}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Un modelo local en CPU puede tardar bastante en contestar.
        signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({
          model,
          stream: false,
          format: request.schema,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.user },
          ],
          options: { num_predict: request.maxTokens, temperature: 0.6 },
        }),
      });
    } catch {
      throw upstreamFailed(`Ollama no responde en ${url}.`);
    }
    if (!response.ok) {
      throw upstreamFailed(
        `Ollama respondió con un error (${response.status}).`,
      );
    }
    const data = (await response.json()) as { message?: { content?: string } };
    return JSON.parse(data.message?.content || '{}');
  }
}
