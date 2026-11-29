/**
 * Schemas zod das entradas da API (docs/04-api.md). Campos desconhecidos são descartados.
 */
import { z } from "zod";

export const loginSchema = z.object({
  password: z.string().min(1, "informe a senha").max(200),
});

// ---------------------------------------------------------------- Matérias

const subjectName = z.string().trim().min(1, "informe o nome").max(60, "até 60 caracteres");
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "use o formato #RRGGBB");
const weeklyGoal = z.number().int("minutos inteiros").min(0).max(10080, "no máximo 10080 min (uma semana)");

export const subjectCreateSchema = z.object({
  name: subjectName,
  color: hexColor.default("#8b5cf6"),
  weeklyGoal: weeklyGoal.default(0),
});

/** Exige pelo menos um campo conhecido. */
function atLeastOneField<T extends Record<string, unknown>>(value: T): boolean {
  return Object.values(value).some((v) => v !== undefined);
}

export const subjectPatchSchema = z
  .object({
    name: subjectName.optional(),
    color: hexColor.optional(),
    weeklyGoal: weeklyGoal.optional(),
  })
  .refine(atLeastOneField, "envie ao menos um campo: name, color ou weeklyGoal");

export type SubjectCreateInput = z.infer<typeof subjectCreateSchema>;
export type SubjectPatchInput = z.infer<typeof subjectPatchSchema>;
