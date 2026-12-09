import { Body, Controller, Delete, Header, HttpCode, Post } from '@nestjs/common';
import { badRequest } from '../common/errors.js';
import { AiServiceClient } from '../providers/ai-service.client.js';
import { ProviderRegistry } from '../providers/provider-registry.service.js';
import { indexSchema, type IndexInput } from './rag.schema.js';

@Controller('rag')
export class RagController {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly service: AiServiceClient,
  ) {}

  /**
   * Parte los apuntes en fragmentos y calcula sus embeddings, para buscar en
   * ellos en cada turno del oral. Devuelve la colección que identifica el índice.
   */
  @Post('index')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  index(@Body({ schema: indexSchema }) input: IndexInput) {
    const provider = this.registry.ragFor(input.profile);
    if (provider.sendsTo && !input.allowExternal) {
      throw badRequest('Autorizá el envío de los apuntes para indexarlos con este proveedor.');
    }
    return provider.index(input.text);
  }

  @Delete('index')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  clear() {
    return this.service.clearRag();
  }
}
