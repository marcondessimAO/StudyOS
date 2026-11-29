/**
 * Consultas de GET /api/stats. Agregações por dia e por hora em SQL ($queryRaw parametrizado),
 * sempre convertendo o instante UTC para o horário local do fuso do app com AT TIME ZONE.
 * A montagem da resposta é pura: src/lib/stats.ts.
 */
import type { PrismaClient } from "@prisma/client";
import {
  buildStats,
  heatmapRange,
  recentRange,
  type DayRow,
  type HourRow,
  type StatsResponse,
} from "../stats";
import { addDays, appTz, dayKey, isoWeekday, startOfDay } from "../time";
import { SESSION_ITEM_SELECT } from "./session-history";

const RECENT_SESSIONS = 4;
const PROFILE_SELECT = { xp: true, streak: true, bestStreak: true, lastStudyDay: true } as const;
const EMPTY_PROFILE = { xp: 0, streak: 0, bestStreak: 0, lastStudyDay: null };

export interface StatsOptions {
  now?: Date;
  tz?: string;
}

/** Minutos e nº de sessões por dia (dia de endedAt no fuso) em [from, to). */
function minutesByDay(db: PrismaClient, from: Date, to: Date, tz: string): Promise<DayRow[]> {
  return db.$queryRaw<DayRow[]>`
    SELECT to_char(("endedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS "day",
           SUM("minutes")::int AS "minutes",
           COUNT(*)::int AS "sessions"
    FROM "StudySession"
    WHERE "endedAt" >= (CAST(${from.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
      AND "endedAt" < (CAST(${to.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
    GROUP BY 1
    ORDER BY 1`;
}

/** Minutos por hora local de início das sessões terminadas em [from, to). */
function minutesByStartHour(db: PrismaClient, from: Date, to: Date, tz: string): Promise<HourRow[]> {
  return db.$queryRaw<HourRow[]>`
    SELECT EXTRACT(HOUR FROM ("startedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::int AS "hour",
           SUM("minutes")::int AS "minutes"
    FROM "StudySession"
    WHERE "endedAt" >= (CAST(${from.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
      AND "endedAt" < (CAST(${to.toISOString()} AS timestamptz) AT TIME ZONE 'UTC')
    GROUP BY 1`;
}

export async function getStats(
  db: PrismaClient,
  { now = new Date(), tz = appTz() }: StatsOptions = {},
): Promise<StatsResponse> {
  const today = dayKey(now, tz);
  const tomorrow = startOfDay(addDays(today, 1), tz);
  const todayStart = startOfDay(today, tz);
  const weekStart = startOfDay(addDays(today, 1 - isoWeekday(today)), tz);
  const heatFrom = startOfDay(heatmapRange(today).from, tz);
  const recentFrom = startOfDay(recentRange(today).from, tz);
  const recentWindow = { gte: recentFrom, lt: tomorrow };

  const [
    profile,
    days,
    hours,
    sessionXpToday,
    claimXpToday,
    avgRating,
    subjects,
    weekBySubject,
    ratingBySubject,
    recentSessions,
    totals,
    unlocked,
  ] = await Promise.all([
    db.profile.findUnique({ where: { id: 1 }, select: PROFILE_SELECT }),
    minutesByDay(db, heatFrom, tomorrow, tz),
    minutesByStartHour(db, recentFrom, tomorrow, tz),
    db.studySession.aggregate({ where: { endedAt: { gte: todayStart, lt: tomorrow } }, _sum: { xp: true } }),
    db.questClaim.aggregate({ where: { day: today }, _sum: { xp: true } }),
    db.studySession.aggregate({ where: { endedAt: recentWindow }, _avg: { rating: true } }),
    db.subject.findMany({
      select: { id: true, name: true, color: true, weeklyGoal: true },
      orderBy: { id: "asc" },
    }),
    db.studySession.groupBy({
      by: ["subjectId"],
      where: { endedAt: { gte: weekStart, lt: tomorrow } },
      _sum: { minutes: true },
    }),
    db.studySession.groupBy({ by: ["subjectId"], where: { endedAt: recentWindow }, _avg: { rating: true } }),
    db.studySession.findMany({
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: RECENT_SESSIONS,
      select: SESSION_ITEM_SELECT,
    }),
    db.studySession.aggregate({ _count: { _all: true }, _sum: { minutes: true } }),
    db.achievement.findMany({ select: { code: true, unlockedAt: true } }),
  ]);

  const weekMinutes = new Map(weekBySubject.map((row) => [row.subjectId, row._sum.minutes ?? 0]));
  const subjectRating = new Map(ratingBySubject.map((row) => [row.subjectId, row._avg.rating]));

  return buildStats({
    today,
    profile: profile ?? EMPTY_PROFILE,
    days,
    hours,
    xpToday: { sessions: sessionXpToday._sum.xp ?? 0, claims: claimXpToday._sum.xp ?? 0 },
    avgRating: avgRating._avg.rating,
    subjects: subjects.map((s) => ({
      ...s,
      weekMinutes: weekMinutes.get(s.id) ?? 0,
      avgRating: subjectRating.get(s.id) ?? null,
    })),
    recentSessions,
    totals: { sessions: totals._count._all, minutes: totals._sum.minutes ?? 0 },
    unlocked,
  });
}
