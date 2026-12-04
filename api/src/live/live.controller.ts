import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { liveSchema, type LiveInput } from './live.schema.js';
import { LiveService } from './live.service.js';

@Controller('ai')
export class LiveController {
  constructor(private readonly live: LiveService) {}

  /** Recibe la oferta WebRTC del navegador y devuelve la respuesta SDP de OpenAI. */
  @Post('live')
  @HttpCode(200)
  @Header('Content-Type', 'application/sdp')
  @Header('Cache-Control', 'no-store')
  createCall(@Body({ schema: liveSchema }) input: LiveInput) {
    return this.live.createCall(input);
  }
}
