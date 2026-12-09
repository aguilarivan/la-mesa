import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { badRequest } from '../common/errors.js';
import { PdfService } from './pdf.service.js';

@Controller('pdf')
export class PdfController {
  constructor(private readonly pdf: PdfService) {}

  /** PDF con texto seleccionable → texto plano para usar como apuntes. */
  @Post()
  @HttpCode(200)
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  extract(@Body() pdf: unknown) {
    if (!Buffer.isBuffer(pdf) || !pdf.length)
      throw badRequest('No llegó el archivo.');
    return this.pdf.extract(pdf);
  }
}
