import {
  availableProfiles,
  configWarnings,
  defaultProfileId,
} from './profiles.js';
import { SettingsService } from './settings.service.js';

const settingsWith = (env: Record<string, string>) =>
  SettingsService.fromEnv(env).current();

describe('perfiles', () => {
  it('ofrece los perfiles fijos y usa demo si no se configuró nada', () => {
    const settings = settingsWith({});
    const profiles = availableProfiles(settings);
    expect(profiles.map((profile) => profile.id)).toEqual([
      'demo',
      'local',
      'local-edge',
      'nube',
    ]);
    expect(defaultProfileId(settings, profiles)).toBe('demo');
  });

  it('respeta PROFILE', () => {
    const settings = settingsWith({ PROFILE: 'nube' });
    expect(defaultProfileId(settings, availableProfiles(settings))).toBe(
      'nube',
    );
  });

  it('arma «personalizado» con los proveedores del .env y lo usa por defecto', () => {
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
    expect(defaultProfileId(settings, profiles)).toBe('personalizado');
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
    ]);
  });
});
