import { z } from 'zod';
import { nonBlank, profileField } from '../common/schemas.js';

/** El frontend manda hasta 200.000 caracteres de apuntes. */
export const indexSchema = z.object({
  profile: profileField,
  text: nonBlank(200_000),
  allowExternal: z.boolean().optional(),
});

export type IndexInput = z.infer<typeof indexSchema>;
