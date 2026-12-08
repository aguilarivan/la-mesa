import type { Settings } from './settings.service.js';

export const sttIds = ['browser', 'whisper', 'openai'] as const;
/** anthropic: Claude con clave de Anthropic. bedrock: Claude en Amazon Bedrock. */
export const llmIds = [
  'rules',
  'ollama',
  'openai',
  'anthropic',
  'bedrock',
] as const;
export const ttsIds = ['browser', 'piper', 'edge', 'openai'] as const;
/** keywords: el navegador elige los apuntes relacionados por palabras clave. */
export const ragIds = ['keywords', 'ollama', 'openai'] as const;

export type SttId = (typeof sttIds)[number];
export type LlmId = (typeof llmIds)[number];
export type TtsId = (typeof ttsIds)[number];
export type RagId = (typeof ragIds)[number];

/**
 * Qué proveedor se usa para escuchar (STT), pensar (LLM), hablar (TTS) y
 * buscar en los apuntes (RAG).
 */
export interface Profile {
  id: string;
  label: string;
  stt: SttId;
  llm: LlmId;
  tts: TtsId;
  rag: RagId;
}

export const presets: readonly Profile[] = [
  {
    id: 'demo',
    label: 'Demo sin IA',
    stt: 'browser',
    llm: 'rules',
    tts: 'browser',
    rag: 'keywords',
  },
  {
    id: 'local',
    label: 'Local',
    stt: 'whisper',
    llm: 'ollama',
    tts: 'piper',
    rag: 'ollama',
  },
  {
    id: 'local-edge',
    label: 'Local + Edge',
    stt: 'whisper',
    llm: 'ollama',
    tts: 'edge',
    rag: 'ollama',
  },
  {
    id: 'nube',
    label: 'Nube (OpenAI)',
    stt: 'openai',
    llm: 'openai',
    tts: 'openai',
    rag: 'openai',
  },
  // Claude no escucha ni habla: el navegador dicta y lee las preguntas.
  {
    id: 'claude',
    label: 'Nube (Claude)',
    stt: 'browser',
    llm: 'anthropic',
    tts: 'browser',
    rag: 'keywords',
  },
  {
    id: 'bedrock',
    label: 'Amazon Bedrock (Claude)',
    stt: 'browser',
    llm: 'bedrock',
    tts: 'browser',
    rag: 'keywords',
  },
];

const isOneOf = <T extends string>(
  ids: readonly T[],
  value?: string,
): value is T => (ids as readonly string[]).includes(value ?? '');

/** Los perfiles fijos y, si el `.env` define algún proveedor, «personalizado». */
export function availableProfiles(settings: Settings): Profile[] {
  const { stt, llm, tts, rag } = settings.custom;
  if (!stt && !llm && !tts && !rag) return [...presets];
  return [
    ...presets,
    {
      id: 'personalizado',
      label: 'Personalizado',
      stt: isOneOf(sttIds, stt) ? stt : 'browser',
      llm: isOneOf(llmIds, llm) ? llm : 'rules',
      tts: isOneOf(ttsIds, tts) ? tts : 'browser',
      rag: isOneOf(ragIds, rag) ? rag : 'keywords',
    },
  ];
}

/** El perfil que indica PROFILE o, si no hay uno válido, el de la demo. */
export function defaultProfileId(
  settings: Settings,
  profiles: Profile[],
): string {
  return profiles.some((profile) => profile.id === settings.profile)
    ? settings.profile!
    : 'demo';
}

/** Valores mal escritos en el `.env`, para avisar al arrancar. */
export function configWarnings(settings: Settings): string[] {
  const warnings: string[] = [];
  const check = (name: string, ids: readonly string[], value?: string) => {
    if (value && !ids.includes(value)) {
      warnings.push(`${name}=${value} no existe. Opciones: ${ids.join(', ')}.`);
    }
  };
  check('STT_PROVIDER', sttIds, settings.custom.stt);
  check('LLM_PROVIDER', llmIds, settings.custom.llm);
  check('TTS_PROVIDER', ttsIds, settings.custom.tts);
  check('RAG_PROVIDER', ragIds, settings.custom.rag);
  const profiles = availableProfiles(settings);
  check(
    'PROFILE',
    profiles.map((profile) => profile.id),
    settings.profile,
  );
  const preferred = profiles.find(
    (profile) => profile.id === defaultProfileId(settings, profiles),
  );
  const usesOpenAi =
    preferred &&
    [preferred.stt, preferred.llm, preferred.tts, preferred.rag].includes(
      'openai',
    );
  const fallback =
    'Mientras tanto se usan el navegador y las repreguntas por reglas.';
  if (usesOpenAi && !settings.openai.key) {
    warnings.push(
      `El perfil «${preferred.label}» usa OpenAI y falta OPENAI_API_KEY: cargala en Configuración (⚙) o ejecutá «npm run configurar-voz». ${fallback}`,
    );
  }
  if (preferred?.llm === 'anthropic' && !settings.anthropic.key) {
    warnings.push(
      `El perfil «${preferred.label}» usa Claude y falta ANTHROPIC_API_KEY: cargala en Configuración (⚙). ${fallback}`,
    );
  }
  if (preferred?.llm === 'bedrock' && !settings.bedrock.token) {
    warnings.push(
      `El perfil «${preferred.label}» usa Amazon Bedrock y falta AWS_BEARER_TOKEN_BEDROCK: cargala en Configuración (⚙). ${fallback}`,
    );
  }
  return warnings;
}
