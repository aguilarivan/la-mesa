import { Injectable } from '@nestjs/common';
import type { Character } from '../characters/character.schema.js';
import { AiServiceClient } from './ai-service.client.js';
import type { AudioInput, SttProvider, TtsProvider } from './provider.types.js';

@Injectable()
export class WhisperSttProvider implements SttProvider {
  readonly id = 'whisper' as const;
  readonly label = 'Whisper local';

  constructor(private readonly service: AiServiceClient) {}

  status() {
    return this.service.engineStatus('whisper');
  }

  transcribe(input: AudioInput) {
    return this.service.transcribe(input);
  }
}

/** Edge TTS corre en el servicio local, pero el texto viaja a Microsoft. */
@Injectable()
export class EdgeTtsProvider implements TtsProvider {
  readonly id = 'edge' as const;
  readonly label = 'Edge TTS';
  readonly sendsTo = 'Microsoft (Edge TTS)';

  constructor(private readonly service: AiServiceClient) {}

  status() {
    return this.service.engineStatus('edge');
  }

  synthesize(text: string, character: Character) {
    const { voice, rate, pitch } = character.voice.edge;
    return this.service.synthesize({
      engine: 'edge',
      text,
      voice,
      rate,
      pitch,
    });
  }
}

@Injectable()
export class PiperTtsProvider implements TtsProvider {
  readonly id = 'piper' as const;
  readonly label = 'Piper (local)';

  constructor(private readonly service: AiServiceClient) {}

  status() {
    return this.service.engineStatus('piper');
  }

  synthesize(text: string, character: Character) {
    const { voice, lengthScale, speaker } = character.voice.piper;
    return this.service.synthesize({
      engine: 'piper',
      text,
      voice,
      length_scale: lengthScale,
      speaker,
    });
  }
}
