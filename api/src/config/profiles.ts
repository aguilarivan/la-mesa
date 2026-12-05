import type { Settings } from './settings.service.js';

export const sttIds = ['browser', 'whisper', 'openai'] as const;
export const llmIds = ['rules', 'ollama', 'openai'] as const;
export const ttsIds = ['browser', 'piper', 'edge', 'openai'] as const;

export type SttId = (typeof sttIds)[number];
export type LlmId = (typeof llmIds)[number];
export type TtsId = (typeof ttsIds)[number];

/** Qué proveedor se usa para escuchar (STT), pensar (LLM) y hablar (TTS). */
export interface Profile {
  id: string;
  label: string;
  stt: SttId;
  llm: LlmId;
  tts: TtsId;
}

export const presets: readonly Profile[] = [
  {
    id: 'demo',
    label: 'Demo sin IA',
    stt: 'browser',
    llm: 'rules',
    tts: 'browser',
  },
  { id: 'local', label: 'Local', stt: 'whisper', llm: 'ollama', tts: 'piper' },
  {
    id: 'local-edge',
    label: 'Local + Edge',
    stt: 'whisper',
    llm: 'ollama',
    tts: 'edge',
  },
  {
    id: 'nube',
    label: 'Nube (OpenAI)',
    stt: 'openai',
    llm: 'openai',
    tts: 'openai',
  },
];

const isOneOf = <T extends string>(
  ids: readonly T[],
  value?: string,
): value is T => (ids as readonly string[]).includes(value ?? '');

/** Los perfiles fijos y, si el `.env` define algún proveedor, «personalizado». */
export function availableProfiles(settings: Settings): Profile[] {
  const { stt, llm, tts } = settings.custom;
  if (!stt && !llm && !tts) return [...presets];
  return [
    ...presets,
    {
      id: 'personalizado',
      label: 'Personalizado',
      stt: isOneOf(sttIds, stt) ? stt : 'browser',
      llm: isOneOf(llmIds, llm) ? llm : 'rules',
      tts: isOneOf(ttsIds, tts) ? tts : 'browser',
    },
  ];
}

/** El perfil que indica PROFILE o, si no hay uno válido, el de OpenAI. */
export function defaultProfileId(
  settings: Settings,
  profiles: Profile[],
): string {
  return profiles.some((profile) => profile.id === settings.profile)
    ? settings.profile!
    : 'nube';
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
    [preferred.stt, preferred.llm, preferred.tts].includes('openai');
  if (usesOpenAi && !settings.openai.key) {
    warnings.push(
      `El perfil «${preferred.label}» usa OpenAI y falta OPENAI_API_KEY: ejecutá «npm run configurar-voz». Mientras tanto se usan el navegador y las repreguntas por reglas.`,
    );
  }
  return warnings;
}
