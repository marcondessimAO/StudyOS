/** Fábricas de dados para os testes de integração (banco *_test). */
import { prisma } from "@/lib/db";

let counter = 0;

export async function makeSubject(
  over: Partial<{ name: string; color: string; weeklyGoal: number }> = {},
): Promise<{ id: number; name: string; color: string; weeklyGoal: number }> {
  counter += 1;
  return prisma.subject.create({
    data: {
      name: over.name ?? `Matéria ${counter}`,
      color: over.color ?? "#8b5cf6",
      weeklyGoal: over.weeklyGoal ?? 0,
    },
    select: { id: true, name: true, color: true, weeklyGoal: true },
  });
}

export interface SessionOverrides {
  endedAt?: Date;
  minutes?: number;
  rating?: number;
  summary?: string;
  topic?: string;
  kind?: string;
  xp?: number;
  bonusXp?: number;
}

/** Sessão já gravada (como se tivesse sido finalizada antes). startedAt = endedAt − minutos. */
export async function makeSession(subjectId: number, over: SessionOverrides = {}) {
  const minutes = over.minutes ?? 30;
  const endedAt = over.endedAt ?? new Date(Date.now() - 60 * 60_000);
  return prisma.studySession.create({
    data: {
      subjectId,
      topic: over.topic ?? "Tópico",
      kind: over.kind ?? "estudo",
      startedAt: new Date(endedAt.getTime() - minutes * 60_000),
      endedAt,
      minutes,
      rating: over.rating ?? 3,
      summary: over.summary ?? "",
      xp: over.xp ?? minutes,
      ...(over.bonusXp !== undefined ? { bonusXp: over.bonusXp } : {}),
    },
  });
}

export async function setProfile(
  data: Partial<{ xp: number; streak: number; bestStreak: number; lastStudyDay: string | null }>,
) {
  return prisma.profile.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
}

export async function getProfile() {
  return prisma.profile.findUnique({ where: { id: 1 } });
}
