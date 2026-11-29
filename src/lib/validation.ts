/**
 * Schemas zod das entradas da API (docs/04-api.md). Campos desconhecidos são descartados.
 */
import { z } from "zod";

export const loginSchema = z.object({
  password: z.string().min(1, "informe a senha").max(200),
});
