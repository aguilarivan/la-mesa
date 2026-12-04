import { z } from 'zod';

/** Texto que se recorta en lugar de rechazarse si viene largo. */
export const clipped = (max: number) =>
  z.string().transform((value) => value.slice(0, max));

/** Como `clipped`, pero un valor ausente o de otro tipo queda vacío. */
export const lenient = (max: number) =>
  z
    .string()
    .catch('')
    .transform((value) => value.slice(0, max));

export const nonBlank = (max: number) =>
  z
    .string()
    .refine((value) => value.trim().length > 0)
    .transform((value) => value.slice(0, max));

export const profileField = z.string().max(40).optional();
export const characterField = z.number().int().nonnegative();
