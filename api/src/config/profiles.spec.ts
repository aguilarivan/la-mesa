import {
  availableProfiles,
  configWarnings,
  defaultProfileId,
} from './profiles.js';
import { SettingsService } from './settings.service.js';

const settingsWith = (env: Record<string, string>) =>
  SettingsService.fromEnv(env).current();

describe('perfiles', () => {
  it('ofrece los perfiles fijos y usa el de OpenAI si no se configuró nada', () => {
    const settings = settingsWith({});
    const profiles = availableProfiles(settings);
    expect(profiles.map((profile) => profile.id)).toEqual([
      'demo',
      'local',
      'local-edge',
      'nube',
      'claude',
      'bedrock',
    ]);
    expect(defaultProfileId(settings, profiles)).toBe('demo');
  });

  it('busca en los apuntes con el mismo proveedor que piensa, si tiene embeddings', () => {
    const rag = Object.fromEntries(
      availableProfiles(settingsWith({})).map((profile) => [
        profile.id,
        profile.rag,
      ]),
    );
    expect(rag).toEqual({
      demo: 'keywords',
      local: 'ollama',
      'local-edge': 'ollama',
      nube: 'openai',
      // Claude no calcula embeddings: busca por palabras clave.
      claude: 'keywords',
      bedrock: 'keywords',
    });
  });

  it('respeta PROFILE', () => {
    const settings = settingsWith({ PROFILE: 'nube' });
    expect(defaultProfileId(settings, availableProfiles(settings))).toBe(
      'nube',
    );
  });

  it('arma «personalizado» con los proveedores del .env', () => {
    const settings = settingsWith({
      STT_PROVIDER: 'whisper',
      LLM_PROVIDER: 'openai',
      TTS_PROVIDER: 'edge',
      RAG_PROVIDER: 'ollama',
    });
    const profiles = availableProfiles(settings);
    expect(profiles.at(-1)).toMatchObject({
      id: 'personalizado',
      stt: 'whisper',
      llm: 'openai',
      tts: 'edge',
      rag: 'ollama',
    });
    // Para elegirlo al abrir hace falta PROFILE=personalizado.
    expect(defaultProfileId(settings, profiles)).toBe('demo');
  });

  it('completa «personalizado» con el navegador y avisa los valores mal escritos', () => {
    const settings = settingsWith({
      STT_PROVIDER: 'wisper',
      RAG_PROVIDER: 'chroma',
      PROFILE: 'nubes',
    });
    expect(availableProfiles(settings).at(-1)).toMatchObject({
      stt: 'browser',
      llm: 'rules',
      tts: 'browser',
      rag: 'keywords',
    });
    expect(configWarnings(settings)).toEqual([
      expect.stringContaining('STT_PROVIDER=wisper'),
      expect.stringContaining('RAG_PROVIDER=chroma'),
      expect.stringContaining('PROFILE=nubes'),
    ]);
  });

  it('avisa la falta de clave solo si el perfil por defecto usa OpenAI', () => {
    expect(configWarnings(settingsWith({}))).toEqual([]);
    expect(configWarnings(settingsWith({ PROFILE: 'nube' }))).toEqual([
      expect.stringContaining('npm run configurar-voz'),
    ]);
    expect(configWarnings(settingsWith({ OPENAI_API_KEY: 'sk-test' }))).toEqual(
      [],
    );
    expect(configWarnings(settingsWith({ PROFILE: 'local' }))).toEqual([]);
  });

  it('avisa la falta de clave de Claude o de Bedrock en su perfil', () => {
    expect(configWarnings(settingsWith({ PROFILE: 'claude' }))).toEqual([
      expect.stringContaining('ANTHROPIC_API_KEY'),
    ]);
    expect(configWarnings(settingsWith({ PROFILE: 'bedrock' }))).toEqual([
      expect.stringContaining('AWS_BEARER_TOKEN_BEDROCK'),
    ]);
    expect(
      configWarnings(
        settingsWith({ PROFILE: 'claude', ANTHROPIC_API_KEY: 'sk-ant-x' }),
      ),
    ).toEqual([]);
  });
});
