/**
 * Schemas zod das entradas da API (docs/04-api.md). Campos desconhecidos são descartados.
 */
import { z } from "zod";
import type { Rating } from "./gamification";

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

// ---------------------------------------------------------------- Sessões

export const SESSION_KINDS = ["estudo", "leitura", "pratica", "revisao", "projeto"] as const;

const isoDate = z
  .string()
  .datetime({ offset: true, message: "use data ISO 8601 (ex.: 2026-11-23T13:00:00.000Z)" })
  .transform((value) => new Date(value));
const id = z.number().int().positive();
const rating = z
  .number()
  .int("nota inteira")
  .min(1)
  .max(5)
  .transform((value) => value as Rating);
const topic = z.string().trim().max(120, "até 120 caracteres");
const summary = z.string().trim().max(500, "até 500 caracteres");
const kind = z.enum(SESSION_KINDS);

/** POST /api/sessions. Os minutos nunca vêm do cliente: são calculados no servidor. */
export const sessionCreateSchema = z.object({
  subjectId: id,
  topic: topic.default(""),
  kind: kind.default("estudo"),
  startedAt: isoDate,
  endedAt: isoDate,
  // Até 7 dias de pausa; a regra de duração líquida (1 min a 12 h) é validada no servidor.
  pausedSeconds: z.number().int().min(0).max(604_800).default(0),
  rating,
  summary: summary.default(""),
});

export type SessionCreateInput = z.infer<typeof sessionCreateSchema>;

/** PATCH /api/sessions/:id: campos editáveis (duração e horários não mudam). */
export const sessionPatchSchema = z
  .object({
    topic: topic.optional(),
    kind: kind.optional(),
    rating: rating.optional(),
    summary: summary.optional(),
    subjectId: id.optional(),
  })
  .refine(atLeastOneField, "envie ao menos um campo: topic, kind, rating, summary ou subjectId");

export type SessionPatchInput = z.infer<typeof sessionPatchSchema>;

/** GET /api/sessions: filtros por startedAt (from inclusivo, to exclusivo), matéria e cursor. */
export const sessionsQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    subjectId: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    cursor: z.coerce.number().int().positive().optional(),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, "from deve ser antes de to");

export type SessionsQuery = z.infer<typeof sessionsQuerySchema>;
