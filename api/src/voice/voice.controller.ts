import {
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { CharactersService } from '../characters/characters.service.js';
import { badRequest } from '../common/errors.js';
import { ProviderRegistry } from '../providers/provider-registry.service.js';
import {
  sttQuerySchema,
  ttsSchema,
  type SttQuery,
  type TtsInput,
} from './voice.schema.js';

@Controller()
export class VoiceController {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly characters: CharactersService,
  ) {}

  /** Audio del micrófono → texto en español, con el STT del perfil. */
  @Post('stt')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async transcribe(
    @Body() audio: unknown,
    @Headers('content-type') mimeType: string,
    @Query({ schema: sttQuerySchema }) query: SttQuery,
  ) {
    // Menos de 1 KB no alcanza ni para el encabezado de una grabación.
    if (!Buffer.isBuffer(audio) || audio.length < 1024) {
      throw badRequest('No llegó audio. Probá grabar de nuevo.');
    }
    const provider = this.registry.sttFor(query.profile);
    const text = await provider.transcribe({
      audio,
      mimeType,
      prompt: query.prompt,
    });
    return { text: text.slice(0, 2500) };
  }

  /** Texto → audio con la voz del personaje, con el TTS del perfil. */
  @Post('tts')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async speak(@Body({ schema: ttsSchema }) input: TtsInput) {
    const character = this.characters.find(input.character);
    if (!character) throw badRequest();
    const provider = this.registry.ttsFor(input.profile);
    const { audio, mimeType } = await provider.synthesize(
      input.text,
      character,
    );
    return new StreamableFile(audio, { type: mimeType, length: audio.length });
  }
}
