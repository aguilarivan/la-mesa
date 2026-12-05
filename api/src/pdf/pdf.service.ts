import { HttpStatus, Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { AppError } from '../common/errors.js';

const maxChars = 200_000;
const unprocessable = (message: string) =>
  new AppError(message, HttpStatus.UNPROCESSABLE_ENTITY);

/** Extrae el texto con `pdftotext` (Poppler), de a un PDF por vez. */
@Injectable()
export class PdfService {
  private busy = false;

  async extract(pdf: Buffer): Promise<string> {
    if (pdf.subarray(0, 5).toString() !== '%PDF-') {
      throw unprocessable('El archivo no parece ser un PDF.');
    }
    if (this.busy) {
      throw new AppError(
        'Hay otro PDF en proceso. Probá de nuevo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.busy = true;
    try {
      const text = await pdftotext(pdf);
      if (!text.trim()) {
        throw unprocessable(
          'El PDF no tiene texto seleccionable. Pegá el texto de tus apuntes.',
        );
      }
      return text;
    } catch (error) {
      if (error instanceof AppError) throw error;
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw unprocessable(
          'Falta pdftotext (Poppler) en esta computadora. Instalalo o pegá el texto.',
        );
      }
      throw unprocessable(
        'No pude leer ese PDF. Probá con otro o pegá el texto.',
      );
    } finally {
      this.busy = false;
    }
  }
}

function pdftotext(pdf: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('pdftotext', ['-enc', 'UTF-8', '-', '-'], {
      timeout: 10_000,
    });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.stderr.resume();
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (piece: string) => {
      if (output.length < maxChars) output += piece;
    });
    child.on('close', (code) =>
      code === 0
        ? resolve(output.slice(0, maxChars))
        : reject(Error('PDF inválido')),
    );
    child.stdin.end(pdf);
  });
}
