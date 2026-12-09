import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError, badRequest } from '../common/errors.js';
import {
  availableProfiles,
  defaultProfileId,
  type LlmId,
  type Profile,
  type RagId,
  type SttId,
  type TtsId,
} from '../config/profiles.js';
import { SettingsService } from '../config/settings.service.js';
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
import { OpenAiClient } from './openai.client.js';
import {
  OpenAiLlmProvider,
  OpenAiSttProvider,
  OpenAiTtsProvider,
} from './openai.providers.js';
import type {
  LlmProvider,
  ProviderStatus,
  RagProvider,
  SttProvider,
  TtsProvider,
} from './provider.types.js';
import { OllamaRagProvider, OpenAiRagProvider } from './rag.providers.js';

export interface PieceStatus extends ProviderStatus {
  id: string;
  label: string;
  /** browser: lo resuelve el frontend (dictado, voz o repreguntas del navegador). */
  runsIn: 'browser' | 'server';
  sendsTo?: string;
}

export interface ProfileStatus {
  id: string;
  label: string;
  stt: PieceStatus;
  llm: PieceStatus;
  tts: PieceStatus;
  rag: PieceStatus;
}

export interface StatusReport {
  defaultProfile: string;
  profiles: ProfileStatus[];
  live: ProviderStatus;
  geminiLive: ProviderStatus;
}

const inBrowser = {
  stt: {
    id: 'browser',
    label: 'Dictado del navegador',
    sendsTo: 'el proveedor de dictado del navegador',
  },
  llm: { id: 'rules', label: 'Repreguntas por reglas' },
  tts: {
    id: 'browser',
    label: 'Voz del navegador',
    // Algunas voces, como las de Google en Chrome, se generan en línea.
    sendsTo: 'el proveedor de voz del navegador (si la voz es en línea)',
  },
  rag: { id: 'keywords', label: 'Palabras clave' },
};

type AnyProvider = SttProvider | LlmProvider | TtsProvider | RagProvider;

/** Elige qué proveedor atiende cada pedido según el perfil. */
@Injectable()
export class ProviderRegistry {
  private readonly sttProviders: Record<Exclude<SttId, 'browser'>, SttProvider>;
  private readonly llmProviders: Record<Exclude<LlmId, 'rules'>, LlmProvider>;
  private readonly ttsProviders: Record<Exclude<TtsId, 'browser'>, TtsProvider>;
  private readonly ragProviders: Record<
    Exclude<RagId, 'keywords'>,
    RagProvider
  >;

  constructor(
    private readonly settings: SettingsService,
    private readonly openai: OpenAiClient,
    openaiStt: OpenAiSttProvider,
    whisperStt: WhisperSttProvider,
    openaiLlm: OpenAiLlmProvider,
    ollamaLlm: OllamaLlmProvider,
    anthropicLlm: AnthropicLlmProvider,
    bedrockLlm: BedrockLlmProvider,
    openaiTts: OpenAiTtsProvider,
    edgeTts: EdgeTtsProvider,
    piperTts: PiperTtsProvider,
    openaiRag: OpenAiRagProvider,
    ollamaRag: OllamaRagProvider,
  ) {
    this.sttProviders = { openai: openaiStt, whisper: whisperStt };
    this.llmProviders = {
      openai: openaiLlm,
      ollama: ollamaLlm,
      anthropic: anthropicLlm,
      bedrock: bedrockLlm,
    };
    this.ttsProviders = { openai: openaiTts, edge: edgeTts, piper: piperTts };
    this.ragProviders = { openai: openaiRag, ollama: ollamaRag };
  }

  profile(id?: string): Profile {
    const settings = this.settings.current();
    const profiles = availableProfiles(settings);
    const wanted = id ?? defaultProfileId(settings, profiles);
    const profile = profiles.find((item) => item.id === wanted);
    if (!profile) throw badRequest('Ese perfil no existe.');
    return profile;
  }

  sttFor(profileId?: string): SttProvider {
    const { stt } = this.profile(profileId);
    if (stt === 'browser') throw handledByBrowser();
    return this.sttProviders[stt];
  }

  llmFor(profileId?: string): LlmProvider {
    const { llm } = this.profile(profileId);
    if (llm === 'rules') throw handledByBrowser();
    return this.llmProviders[llm];
  }

  ttsFor(profileId?: string): TtsProvider {
    const { tts } = this.profile(profileId);
    if (tts === 'browser') throw handledByBrowser();
    return this.ttsProviders[tts];
  }

  ragFor(profileId?: string): RagProvider {
    const { rag } = this.profile(profileId);
    if (rag === 'keywords') throw handledByBrowser();
    return this.ragProviders[rag];
  }

  async status(): Promise<StatusReport> {
    const settings = this.settings.current();
    const profiles = availableProfiles(settings);
    const checks = new Map<object, Promise<ProviderStatus>>();
    const describe = async (
      provider: AnyProvider | undefined,
      fallback: { id: string; label: string; sendsTo?: string },
    ): Promise<PieceStatus> => {
      if (!provider) return { ...fallback, runsIn: 'browser', available: true };
      if (!checks.has(provider)) checks.set(provider, provider.status());
      const status = await checks.get(provider)!;
      return {
        id: provider.id,
        label: provider.label,
        runsIn: 'server',
        sendsTo: provider.sendsTo,
        ...status,
      };
    };
    const report = await Promise.all(
      profiles.map(async (profile) => ({
        id: profile.id,
        label: profile.label,
        stt: await describe(
          profile.stt === 'browser'
            ? undefined
            : this.sttProviders[profile.stt],
          inBrowser.stt,
        ),
        llm: await describe(
          profile.llm === 'rules' ? undefined : this.llmProviders[profile.llm],
          inBrowser.llm,
        ),
        tts: await describe(
          profile.tts === 'browser'
            ? undefined
            : this.ttsProviders[profile.tts],
          inBrowser.tts,
        ),
        rag: await describe(
          profile.rag === 'keywords'
            ? undefined
            : this.ragProviders[profile.rag],
          inBrowser.rag,
        ),
      })),
    );
    return {
      defaultProfile: defaultProfileId(settings, profiles),
      profiles: report,
      live: this.openai.status(),
      geminiLive: { available: Boolean(settings.gemini.key) },
    };
  }
}

const handledByBrowser = () =>
  new AppError('Este perfil lo resuelve el navegador.', HttpStatus.CONFLICT);
