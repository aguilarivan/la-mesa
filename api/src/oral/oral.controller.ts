import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import {
  summarySchema,
  turnSchema,
  type SummaryInput,
  type TurnInput,
} from './oral.schema.js';
import { OralService } from './oral.service.js';

@Controller('ai')
export class OralController {
  constructor(private readonly oral: OralService) {}

  /** Apertura, repregunta o devolución del personaje, según el modo. */
  @Post('turn')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  turn(@Body({ schema: turnSchema }) input: TurnInput) {
    return this.oral.turn(input);
  }

  /** Comentario final y sugerencias de estudio de la mesa. */
  @Post('summary')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  summary(@Body({ schema: summarySchema }) input: SummaryInput) {
    return this.oral.summary(input);
  }
}
