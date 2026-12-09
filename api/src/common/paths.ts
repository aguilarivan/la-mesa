import { resolve } from 'node:path';

/** Raíz del repositorio: este archivo vive en api/src/common (o api/dist/common). */
export const repoRoot = resolve(import.meta.dirname, '../../..');
export const webDir = resolve(repoRoot, 'web');
export const envFile = resolve(repoRoot, '.env');
