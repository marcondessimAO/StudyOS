import type { Prisma, PrismaClient } from "@prisma/client";
import {
  displayStreak,
  evaluateAchievements,
  nextStreak,
  sessionXp,
  type ProfileSnapshot,
} from "../gamification";
import { ApiError } from "../http";
import { recomputeProfile } from "../profile";
import { questsCompletedBy } from "../quests";
import { buildReward, sessionMinutes, type Reward } from "../sessions";
import { addDays, appTz, dayKey, startOfDay, startOfWeekKey, type DayKey } from "../time";
import type { SessionCreateInput } from "../validation";

type Tx = Prisma.TransactionClient;

const PROFILE_ID = 1;
const EMPTY_PROFILE: ProfileSnapshot = { xp: 0, streak: 0, bestStreak: 0, lastStudyDay: null };
const PROFILE_SELECT = { xp: true, streak: true, bestStreak: true, lastStudyDay: true } as const;

export interface FinishOptions {
  now?: Date;
  tz?: string;
  /** Sorteio do lucky_double (injetado nos testes). */
  random?: () => number;
}

export interface FinishResult {
  session: { id: number; minutes: number; xp: number };
  reward: Reward;
}

/** Intervalo [início, fim) de um dia civil no fuso, para filtrar por endedAt. */
function dayRange(day: DayKey, tz: string): { gte: Date; lt: Date } {
  return { gte: startOfDay(day, tz), lt: startOfDay(addDays(day, 1), tz) };
}

/** Intervalo [segunda, próxima segunda) da semana que contém o instante. */
function weekRange(date: Date, tz: string): { gte: Date; lt: Date } {
  const monday = startOfWeekKey(date, tz);
  return { gte: startOfDay(monday, tz), lt: startOfDay(addDays(monday, 7), tz) };
}

/**
 * Atualiza o Profile depois de gravar a sessão. Normalmente de forma incremental; se a sessão é de
 * um dia anterior ao lastStudyDay (lançada depois), recalcula tudo do zero (ADR-0004).
 */
async function applyToProfile(
  tx: Tx,
  before: ProfileSnapshot,
  day: DayKey,
  minutes: number,
  xpGained: number,
  tz: string,
): Promise<ProfileSnapshot> {
  if (before.lastStudyDay !== null && day < before.lastStudyDay) return recomputeProfile(tx, tz);
  const after: ProfileSnapshot = { ...nextStreak(before, day, minutes), xp: before.xp + xpGained };
  await tx.profile.upsert({
    where: { id: PROFILE_ID },
    update: after,
    create: { id: PROFILE_ID, ...after },
  });
  return after;
}

/**
 * POST /api/sessions: grava a sessão, atualiza o perfil, avalia conquistas e monta o reward,
 * tudo numa única transação. Regras em src/lib (gamification, quests, sessions).
 */
export async function finishSession(
  db: PrismaClient,
  input: SessionCreateInput,
  { now = new Date(), tz = appTz(), random = Math.random }: FinishOptions = {},
): Promise<FinishResult> {
  const timing = sessionMinutes(input, now);
  if (!timing.ok) throw new ApiError(400, "invalid_input", timing.message);
  const { minutes } = timing;
  const day = dayKey(input.endedAt, tz);

  return db.$transaction(async (tx) => {
    const subject = await tx.subject.findUnique({
      where: { id: input.subjectId },
      select: { id: true, weeklyGoal: true },
    });
    if (!subject) throw new ApiError(404, "not_found", "Matéria não encontrada.");

    const [profileRow, sessionsOfDay, claimsOfDay, week] = await Promise.all([
      tx.profile.findUnique({ where: { id: PROFILE_ID }, select: PROFILE_SELECT }),
      tx.studySession.findMany({
        where: { endedAt: dayRange(day, tz) },
        select: { minutes: true, rating: true, summary: true },
      }),
      tx.questClaim.findMany({ where: { day }, select: { code: true } }),
      tx.studySession.aggregate({
        where: { subjectId: subject.id, endedAt: weekRange(input.endedAt, tz) },
        _sum: { minutes: true },
      }),
    ]);
    const before: ProfileSnapshot = profileRow ?? EMPTY_PROFILE;

    // Primeira do dia = nenhuma sessão já gravada no dia (inclusive as de menos de 10 min).
    const gained = sessionXp({
      minutes,
      rating: input.rating,
      isFirstOfDay: sessionsOfDay.length === 0,
      random,
    });
    const created = await tx.studySession.create({
      data: {
        subjectId: subject.id,
        topic: input.topic,
        kind: input.kind,
        startedAt: input.startedAt,
        endedAt: input.endedAt,
        minutes,
        rating: input.rating,
        summary: input.summary,
        xp: gained.total,
        bonusXp: gained.total - gained.base,
      },
      select: { id: true },
    });

    const after = await applyToProfile(tx, before, day, minutes, gained.total, tz);

    const [totals, unlocked] = await Promise.all([
      tx.studySession.aggregate({ _count: { _all: true }, _sum: { minutes: true } }),
      tx.achievement.findMany({ select: { code: true } }),
    ]);
    const newAchievements = evaluateAchievements(
      {
        totalSessions: totals._count._all,
        totalMinutes: totals._sum.minutes ?? 0,
        streak: after.streak,
        session: { startedAt: input.startedAt, endedAt: input.endedAt, minutes, rating: input.rating },
      },
      unlocked.map((a) => a.code),
      tz,
    );
    if (newAchievements.length > 0) {
      await tx.achievement.createMany({
        data: newAchievements.map((code) => ({ code, unlockedAt: now })),
        skipDuplicates: true,
      });
    }

    // Missões são só do dia de hoje: sessão lançada em outro dia não completa nada coletável.
    const questSession = { minutes, rating: input.rating, summary: input.summary };
    const questsCompleted =
      day === dayKey(now, tz)
        ? questsCompletedBy(sessionsOfDay, [...sessionsOfDay, questSession], claimsOfDay)
        : [];

    return {
      session: { id: created.id, minutes, xp: gained.total },
      reward: buildReward({
        xpBefore: before.xp,
        gained,
        minutes,
        streakBefore: displayStreak(before, dayKey(now, tz)),
        after,
        newAchievements,
        subjectWeek: { minutesBefore: week._sum.minutes ?? 0, goal: subject.weeklyGoal },
        questsCompleted,
      }),
    };
  });
}
