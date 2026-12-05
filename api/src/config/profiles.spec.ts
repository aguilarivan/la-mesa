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
    ]);
    expect(defaultProfileId(settings, profiles)).toBe('nube');
  });

  it('respeta PROFILE', () => {
    const settings = settingsWith({ PROFILE: 'demo' });
    expect(defaultProfileId(settings, availableProfiles(settings))).toBe(
      'demo',
    );
  });

  it('arma «personalizado» con los proveedores del .env', () => {
    const settings = settingsWith({
      STT_PROVIDER: 'whisper',
      LLM_PROVIDER: 'openai',
      TTS_PROVIDER: 'edge',
    });
    const profiles = availableProfiles(settings);
    expect(profiles.at(-1)).toMatchObject({
      id: 'personalizado',
      stt: 'whisper',
      llm: 'openai',
      tts: 'edge',
    });
    // Para elegirlo al abrir hace falta PROFILE=personalizado.
    expect(defaultProfileId(settings, profiles)).toBe('nube');
  });

  it('completa «personalizado» con el navegador y avisa los valores mal escritos', () => {
    const settings = settingsWith({ STT_PROVIDER: 'wisper', PROFILE: 'nubes' });
    expect(availableProfiles(settings).at(-1)).toMatchObject({
      stt: 'browser',
      llm: 'rules',
      tts: 'browser',
    });
    expect(configWarnings(settings)).toEqual([
      expect.stringContaining('STT_PROVIDER=wisper'),
      expect.stringContaining('PROFILE=nubes'),
      expect.stringContaining('falta OPENAI_API_KEY'),
    ]);
  });

  it('avisa la falta de clave solo si el perfil por defecto usa OpenAI', () => {
    expect(configWarnings(settingsWith({}))).toEqual([
      expect.stringContaining('npm run configurar-voz'),
    ]);
    expect(configWarnings(settingsWith({ OPENAI_API_KEY: 'sk-test' }))).toEqual(
      [],
    );
    expect(configWarnings(settingsWith({ PROFILE: 'local' }))).toEqual([]);
  });
});
