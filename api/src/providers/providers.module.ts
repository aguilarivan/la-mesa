import { Module } from '@nestjs/common';
import { AiServiceClient } from './ai-service.client.js';
import {
  EdgeTtsProvider,
  PiperTtsProvider,
  WhisperSttProvider,
} from './local.providers.js';
import { OllamaLlmProvider } from './ollama-llm.provider.js';
import { OpenAiClient } from './openai.client.js';
import {
  OpenAiLlmProvider,
  OpenAiSttProvider,
  OpenAiTtsProvider,
} from './openai.providers.js';
import { ProviderRegistry } from './provider-registry.service.js';
import { StatusController } from './status.controller.js';

@Module({
  controllers: [StatusController],
  providers: [
    OpenAiClient,
    AiServiceClient,
    OpenAiSttProvider,
    OpenAiLlmProvider,
    OpenAiTtsProvider,
    OllamaLlmProvider,
    WhisperSttProvider,
    EdgeTtsProvider,
    PiperTtsProvider,
    ProviderRegistry,
  ],
  exports: [ProviderRegistry, OpenAiClient],
})
export class ProvidersModule {}
