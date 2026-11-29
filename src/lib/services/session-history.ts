/**
 * Histórico de sessões: listar (cursor + filtros), editar e excluir (docs/04-api.md).
 * Editar a nota ou excluir recalcula o Profile (ADR-0004).
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { baseXp } from "../gamification";
import { ApiError } from "../http";
import { recomputeProfile } from "../profile";
import { appTz } from "../time";
import type { SessionPatchInput, SessionsQuery } from "../validation";

export interface SessionItem {
  id: number;
  subjectId: number;
  subject: { id: number; name: string; color: string };
  topic: string;
  kind: string;
  startedAt: Date;
  endedAt: Date;
  minutes: number;
  rating: number;
  summary: string;
  xp: number;
}

export interface SessionPage {
  items: SessionItem[];
  nextCursor: number | null;
}

export const SESSION_ITEM_SELECT = {
  id: true,
  subjectId: true,
  subject: { select: { id: true, name: true, color: true } },
  topic: true,
  kind: true,
  startedAt: true,
  endedAt: true,
  minutes: true,
  rating: true,
  summary: true,
  xp: true,
} as const;

const sessionNotFound = () => new ApiError(404, "not_found", "Sessão não encontrada.");
const subjectNotFound = () => new ApiError(404, "not_found", "Matéria não encontrada.");

/**
 * Página de sessões em ordem de startedAt decrescente (empate pelo id). O cursor é o id da última
 * sessão da página anterior; a próxima página começa logo depois dela (paginação por chave).
 */
export async function listSessions(db: PrismaClient, query: SessionsQuery): Promise<SessionPage> {
  const filters: Prisma.StudySessionWhereInput[] = [];
  if (query.subjectId !== undefined) filters.push({ subjectId: query.subjectId });
  if (query.from || query.to) filters.push({ startedAt: { gte: query.from, lt: query.to } });

  if (query.cursor !== undefined) {
    const cursor = await db.studySession.findUnique({
      where: { id: query.cursor },
      select: { id: true, startedAt: true },
    });
    if (!cursor) throw new ApiError(400, "invalid_input", "cursor inválido.");
    filters.push({
      OR: [{ startedAt: { lt: cursor.startedAt } }, { startedAt: cursor.startedAt, id: { lt: cursor.id } }],
    });
  }

  const rows = await db.studySession.findMany({
    where: { AND: filters },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    select: SESSION_ITEM_SELECT,
  });
  const hasMore = rows.length > query.limit;
  const items = hasMore ? rows.slice(0, query.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

/**
 * Edita tópico, tipo, nota, resumo ou matéria. Mudar a nota recalcula só a base do XP e mantém o
 * bônus gravado (xp = baseXp + bonusXp). Mudar nota ou matéria recalcula o Profile.
 */
export async function updateSession(
  db: PrismaClient,
  id: number,
  patch: SessionPatchInput,
  tz: string = appTz(),
): Promise<SessionItem> {
  return db.$transaction(async (tx) => {
    const current = await tx.studySession.findUnique({
      where: { id },
      select: { minutes: true, bonusXp: true },
    });
    if (!current) throw sessionNotFound();
    if (patch.subjectId !== undefined) {
      const subject = await tx.subject.findUnique({ where: { id: patch.subjectId }, select: { id: true } });
      if (!subject) throw subjectNotFound();
    }

    const data: Prisma.StudySessionUncheckedUpdateInput = { ...patch };
    if (patch.rating !== undefined) data.xp = baseXp(current.minutes, patch.rating) + current.bonusXp;
    const updated = await tx.studySession.update({ where: { id }, data, select: SESSION_ITEM_SELECT });

    if (patch.rating !== undefined || patch.subjectId !== undefined) await recomputeProfile(tx, tz);
    return updated;
  });
}

/** Exclui a sessão e recalcula o Profile. XP de missões já coletadas permanece (doc 05). */
export async function deleteSession(db: PrismaClient, id: number, tz: string = appTz()): Promise<void> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.studySession.deleteMany({ where: { id } });
    if (count === 0) throw sessionNotFound();
    await recomputeProfile(tx, tz);
  });
}
