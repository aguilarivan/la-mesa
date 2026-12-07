import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { GeminiLiveService } from './gemini-live.service.js';
import {
  liveContextSchema,
  liveSchema,
  type LiveContext,
  type LiveInput,
} from './live.schema.js';
import { LiveService } from './live.service.js';

@Controller('ai')
export class LiveController {
  constructor(
    private readonly live: LiveService,
    private readonly gemini: GeminiLiveService,
  ) {}

  @Post('live/gemini')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  createGeminiSession(@Body({ schema: liveContextSchema }) input: LiveContext) {
    return this.gemini.createSession(input);
  }

  /** Recibe la oferta WebRTC del navegador y devuelve la respuesta SDP de OpenAI. */
  @Post('live')
  @HttpCode(200)
  @Header('Content-Type', 'application/sdp')
  @Header('Cache-Control', 'no-store')
  createCall(@Body({ schema: liveSchema }) input: LiveInput) {
    return this.live.createCall(input);
  }
}
