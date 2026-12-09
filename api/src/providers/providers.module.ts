import { Module } from '@nestjs/common';
import { AiServiceClient } from './ai-service.client.js';
import {
  EdgeTtsProvider,
  PiperTtsProvider,
  WhisperSttProvider,
} from './local.providers.js';
import {
  AnthropicLlmProvider,
  BedrockLlmProvider,
} from './claude.providers.js';
import { OllamaLlmProvider } from './ollama-llm.provider.js';
import { OllamaModels } from './ollama.models.js';
import { OpenAiClient } from './openai.client.js';
import {
  OpenAiLlmProvider,
  OpenAiSttProvider,
  OpenAiTtsProvider,
} from './openai.providers.js';
import { ProviderRegistry } from './provider-registry.service.js';
import { OllamaRagProvider, OpenAiRagProvider } from './rag.providers.js';
import { StatusController } from './status.controller.js';

@Module({
  controllers: [StatusController],
  providers: [
    OpenAiClient,
    AiServiceClient,
    OpenAiSttProvider,
    OpenAiLlmProvider,
    OpenAiTtsProvider,
    OllamaModels,
    OllamaLlmProvider,
    AnthropicLlmProvider,
    BedrockLlmProvider,
    WhisperSttProvider,
    EdgeTtsProvider,
    PiperTtsProvider,
    OpenAiRagProvider,
    OllamaRagProvider,
    ProviderRegistry,
  ],
  exports: [ProviderRegistry, OpenAiClient, AiServiceClient],
})
export class ProvidersModule {}
