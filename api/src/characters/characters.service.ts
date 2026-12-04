import { Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { webDir } from '../common/paths.js';
import { characterSchema, type Character } from './character.schema.js';

/** El plantel se lee una vez al arrancar; si el JSON está mal, la API no inicia. */
@Injectable()
export class CharactersService {
  private readonly cards: Character[] = z
    .array(characterSchema)
    .min(1)
    .parse(JSON.parse(readFileSync(join(webDir, 'characters.json'), 'utf8')));

  get count(): number {
    return this.cards.length;
  }

  find(index: number): Character | undefined {
    return Number.isInteger(index) ? this.cards[index] : undefined;
  }
}
