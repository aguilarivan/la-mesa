import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { turnSchema, type TurnInput } from './oral.schema.js';
import { OralService } from './oral.service.js';

@Controller('ai')
export class OralController {
  constructor(private readonly oral: OralService) {}

  /** Pregunta de apertura, repregunta o devolución del personaje. */
  @Post('turn')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  turn(@Body({ schema: turnSchema }) input: TurnInput) {
    return this.oral.turn(input);
  }
}
