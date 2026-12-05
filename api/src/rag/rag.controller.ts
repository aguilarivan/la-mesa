import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { ProviderRegistry } from '../providers/provider-registry.service.js';
import { indexSchema, type IndexInput } from './rag.schema.js';

@Controller('rag')
export class RagController {
  constructor(private readonly registry: ProviderRegistry) {}

  /**
   * Parte los apuntes en fragmentos y calcula sus embeddings, para buscar en
   * ellos en cada turno del oral. Devuelve la colección que identifica el índice.
   */
  @Post('index')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  index(@Body({ schema: indexSchema }) input: IndexInput) {
    return this.registry.ragFor(input.profile).index(input.text);
  }
}
