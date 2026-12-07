import { Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { envFile } from '../common/paths.js';

type Env = Record<string, string | undefined>;

/** Variables del entorno, completadas con las del `.env` de la raíz. */
export function readEnv(): Env {
  let local: Env = {};
  try {
    local = parseEnv(readFileSync(envFile, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return { ...local, ...process.env };
}

export interface Settings {
  /** Perfil por defecto: demo, local, local-edge, nube o personalizado. */
  profile?: string;
  /** Proveedores del perfil «personalizado». */
  custom: { stt?: string; llm?: string; tts?: string; rag?: string };
  openai: {
    key?: string;
    baseUrl: string;
    chatModel: string;
    sttModel: string;
    ttsModel: string;
    realtimeModel: string;
    realtimeTranscribeModel: string;
    /** Embeddings para buscar en los apuntes (RAG). */
    embedModel: string;
  };
  gemini: { key?: string; liveModel: string };
  ollama: { url: string; model: string; embedModel: string };
  aiService: { url: string };
}

const trimSlash = (url: string) => url.replace(/\/+$/, '');

/**
 * Lee la configuración en cada consulta en lugar de usar @nestjs/config,
 * que la carga una sola vez: así una clave guardada con
 * `npm run configurar-voz` funciona sin reiniciar la API.
 */
@Injectable()
export class SettingsService {
  protected source: () => Env = readEnv;
  private geminiSessionKey?: string;

  connectGeminiForSession(key: string): void {
    this.geminiSessionKey = key;
  }

  /** Para tests: configuración fija, sin leer el entorno ni el `.env`. */
  static fromEnv(env: Env): SettingsService {
    const settings = new SettingsService();
    settings.source = () => env;
    return settings;
  }

  current(): Settings {
    const env = this.source();
    const get = (name: string) => env[name]?.trim() || undefined;
    return {
      profile: get('PROFILE'),
      custom: {
        stt: get('STT_PROVIDER'),
        llm: get('LLM_PROVIDER'),
        tts: get('TTS_PROVIDER'),
        rag: get('RAG_PROVIDER'),
      },
      openai: {
        key: get('OPENAI_API_KEY'),
        baseUrl: trimSlash(
          get('OPENAI_BASE_URL') ?? 'https://api.openai.com/v1',
        ),
        chatModel: get('OPENAI_MODEL') ?? 'gpt-4.1-mini',
        sttModel: get('OPENAI_STT_MODEL') ?? 'whisper-1',
        ttsModel: get('OPENAI_TTS_MODEL') ?? 'gpt-4o-mini-tts',
        realtimeModel: get('OPENAI_REALTIME_MODEL') ?? 'gpt-realtime-2.1-mini',
        realtimeTranscribeModel:
          get('OPENAI_REALTIME_TRANSCRIBE_MODEL') ?? 'gpt-transcribe',
        embedModel: get('OPENAI_EMBED_MODEL') ?? 'text-embedding-3-small',
      },
      gemini: {
        key: get('GEMINI_API_KEY') ?? this.geminiSessionKey,
        liveModel: get('GEMINI_LIVE_MODEL') ?? 'gemini-4-live',
      },
      ollama: {
        url: trimSlash(get('OLLAMA_URL') ?? 'http://127.0.0.1:11434'),
        model: get('OLLAMA_MODEL') ?? 'gemma3:4b',
        embedModel: get('OLLAMA_EMBED_MODEL') ?? 'bge-m3',
      },
      aiService: {
        url: trimSlash(get('AI_SERVICE_URL') ?? 'http://127.0.0.1:8001'),
      },
    };
  }
}
