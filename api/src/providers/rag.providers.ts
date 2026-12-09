import { Injectable } from '@nestjs/common';
import { SettingsService } from '../config/settings.service.js';
import { AiServiceClient } from './ai-service.client.js';
import { OllamaModels } from './ollama.models.js';
import { OpenAiClient } from './openai.client.js';
import type { RagProvider } from './provider.types.js';

/** Los apuntes se procesan en el servicio de Python, pero viajan a OpenAI. */
@Injectable()
export class OpenAiRagProvider implements RagProvider {
  readonly id = 'openai' as const;
  readonly label = 'Embeddings de OpenAI';
  readonly sendsTo = 'OpenAI';

  constructor(
    private readonly settings: SettingsService,
    private readonly openai: OpenAiClient,
    private readonly service: AiServiceClient,
  ) {}

  async status() {
    const key = this.openai.status();
    return key.available ? this.service.engineStatus('rag-openai') : key;
  }

  index(text: string) {
    const model = this.settings.current().openai.embedModel;
    return this.service.ragIndex({ provider: 'openai', model, text });
  }

  search(collection: string, query: string, k: number) {
    return this.service.ragSearch(this.id, collection, query, k);
  }
}

@Injectable()
export class OllamaRagProvider implements RagProvider {
  readonly id = 'ollama' as const;
  readonly label = 'Embeddings de Ollama (local)';

  constructor(
    private readonly settings: SettingsService,
    private readonly service: AiServiceClient,
    private readonly models: OllamaModels,
  ) {}

  async status() {
    const [service, model] = await Promise.all([
      this.service.engineStatus('rag-ollama'),
      this.models.status(this.settings.current().ollama.embedModel),
    ]);
    return service.available ? model : service;
  }

  index(text: string) {
    const model = this.settings.current().ollama.embedModel;
    return this.service.ragIndex({ provider: 'ollama', model, text });
  }

  search(collection: string, query: string, k: number) {
    return this.service.ragSearch(this.id, collection, query, k);
  }
}
