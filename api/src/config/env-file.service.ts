import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { lstat, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { AppError } from '../common/errors.js';
import { envFile } from '../common/paths.js';

/** Nombre de la variable de una línea `NOMBRE=valor` (o `export NOMBRE=valor`). */
const assignment = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/;

/**
 * Cambia variables del `.env` sin tocar el resto: comentarios, orden y otras
 * variables quedan como estaban. `null` borra la variable.
 */
export function updateEnvText(
  text: string,
  changes: Record<string, string | null>,
): string {
  const pending = new Map(Object.entries(changes));
  const lines: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const name = assignment.exec(line)?.[1];
    if (!name || !Object.hasOwn(changes, name)) {
      lines.push(line);
      continue;
    }
    // La primera aparición se reemplaza en su lugar; las repetidas se borran.
    const value = pending.get(name);
    pending.delete(name);
    if (value != null) lines.push(`${name}=${value}`);
  }
  while (lines.length && lines.at(-1) === '') lines.pop();
  for (const [name, value] of pending) {
    if (value != null) lines.push(`${name}=${value}`);
  }
  return lines.length ? `${lines.join('\n')}\n` : '';
}

/** Escribe el `.env` de la raíz, que la API y el servicio local releen en cada pedido. */
@Injectable()
export class EnvFileService {
  protected file = envFile;
  private pending = Promise.resolve();

  /** Para tests: otro archivo. */
  static at(file: string): EnvFileService {
    const service = new EnvFileService();
    service.file = file;
    return service;
  }

  update(changes: Record<string, string | null>): Promise<void> {
    const operation = this.pending.then(() => this.writeChanges(changes));
    this.pending = operation.catch(() => {});
    return operation;
  }

  private async writeChanges(
    changes: Record<string, string | null>,
  ): Promise<void> {
    let text = '';
    try {
      const info = await lstat(this.file);
      if (info.isSymbolicLink()) {
        throw new AppError(
          'El archivo .env es un enlace: cambiá la configuración en su destino.',
          409,
        );
      }
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    // Se escribe aparte y se reemplaza de una vez: nunca queda un .env a medias.
    const staged = join(
      dirname(this.file),
      `.${basename(this.file)}.${randomBytes(6).toString('hex')}`,
    );
    try {
      await writeFile(staged, updateEnvText(text, changes), { mode: 0o600 });
      await rename(staged, this.file);
    } finally {
      await rm(staged, { force: true });
    }
  }
}
