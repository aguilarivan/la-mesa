import { Global, Module } from '@nestjs/common';
import { CharactersService } from './characters/characters.service.js';
import { FETCH, type Fetch } from './common/fetch.js';
import { SettingsService } from './config/settings.service.js';

const realFetch: Fetch = (input, init) => fetch(input, init);

@Global()
@Module({
  providers: [
    SettingsService,
    CharactersService,
    { provide: FETCH, useValue: realFetch },
  ],
  exports: [SettingsService, CharactersService, FETCH],
})
export class CoreModule {}
