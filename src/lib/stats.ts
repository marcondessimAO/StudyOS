/**
 * Montagem pura da resposta de GET /api/stats (docs/04-api.md). As consultas ficam em
 * services/stats.ts; aqui só entram dados já agregados por dia/hora no fuso do app.
 */
import {
  ACHIEVEMENTS,
  achievementProgress,
  displayStreak,
  progressInLevel,
  xpToNext,
  type AchievementCode,
  type AchievementProgress,
  type ProfileSnapshot,
} from "./gamification";
import type { SessionItem } from "./services/session-history";
import { addDays, isoWeekday, type DayKey } from "./time";

export const HEATMAP_WEEKS = 12;
export const RECENT_DAYS = 30;
export const BEST_WINDOW_HOURS = 3;

export interface DayRow {
  day: DayKey;
  minutes: number;
  sessions: number;
}

export interface HourRow {
  /** Hora local (0–23) de início das sessões. */
  hour: number;
  minutes: number;
}

export interface SubjectRaw {
  id: number;
  name: string;
  color: string;
  weeklyGoal: number;
  /** Minutos na semana atual (segunda a hoje). */
  weekMinutes: number;
  /** Nota média nos últimos 30 dias (null sem sessões). */
  avgRating: number | null;
}

export interface StatsRaw {
  today: DayKey;
  profile: ProfileSnapshot;
  /** Dias com estudo dentro de heatmapRange(today), em ordem. */
  days: DayRow[];
  /** Minutos por hora de início nos últimos 30 dias. */
  hours: HourRow[];
  xpToday: { sessions: number; claims: number };
  /** Nota média de todas as sessões nos últimos 30 dias. */
  avgRating: number | null;
  subjects: SubjectRaw[];
  recentSessions: SessionItem[];
  totals: { sessions: number; minutes: number };
  unlocked: { code: string; unlockedAt: Date }[];
}

export interface StatsAchievement {
  code: AchievementCode;
  name: string;
  description: string;
  icon: string;
  unlocked: boolean;
  unlockedAt: string | null;
  progress: AchievementProgress;
}

export interface StatsResponse {
  day: DayKey;
  profile: {
    xp: number;
    level: number;
    xpToNext: number;
    levelProgress: { current: number; needed: number; fraction: number };
    streak: number;
    bestStreak: number;
    lastStudyDay: DayKey | null;
  };
  today: { minutes: number; sessions: number; xp: number };
  week: { start: DayKey; minutes: number; goalMinutes: number };
  month: { minutes: number };
  avgRating: number | null;
  bestHours: { startHour: number; endHour: number; minutes: number } | null;
  heatmapRange: { from: DayKey; to: DayKey };
  heatmap: DayRow[];
  bySubject: {
    subjectId: number;
    name: string;
    color: string;
    minutes: number;
    weeklyGoal: number;
    avgRating: number | null;
  }[];
  recentSessions: SessionItem[];
  achievements: StatsAchievement[];
}

function mondayOf(day: DayKey): DayKey {
  return addDays(day, 1 - isoWeekday(day));
}

/** 12 semanas completas para o grid do heatmap: da segunda-feira de 11 semanas atrás até hoje. */
export function heatmapRange(today: DayKey): { from: DayKey; to: DayKey } {
  return { from: addDays(mondayOf(today), -7 * (HEATMAP_WEEKS - 1)), to: today };
}

/** Últimos 30 dias contando hoje (aproveitamento e melhor faixa de horário). */
export function recentRange(today: DayKey): { from: DayKey; to: DayKey } {
  return { from: addDays(today, -(RECENT_DAYS - 1)), to: today };
}

export function summarizeDays(
  days: DayRow[],
  today: DayKey,
): {
  today: { minutes: number; sessions: number };
  week: { start: DayKey; minutes: number };
  month: { minutes: number };
} {
  const weekStart = mondayOf(today);
  const monthPrefix = today.slice(0, 7);
  const sum = (rows: DayRow[]) => rows.reduce((total, row) => total + row.minutes, 0);
  const todayRow = days.find((row) => row.day === today);
  return {
    today: { minutes: todayRow?.minutes ?? 0, sessions: todayRow?.sessions ?? 0 },
    week: { start: weekStart, minutes: sum(days.filter((row) => row.day >= weekStart && row.day <= today)) },
    month: { minutes: sum(days.filter((row) => row.day.startsWith(monthPrefix) && row.day <= today)) },
  };
}

/** Faixa de `width` horas seguidas (sem atravessar a meia-noite) com mais minutos; empate → mais cedo. */
export function bestWindow(
  hours: HourRow[],
  width: number = BEST_WINDOW_HOURS,
): { startHour: number; endHour: number; minutes: number } | null {
  const byHour = new Array<number>(24).fill(0);
  for (const row of hours) byHour[row.hour] += row.minutes;
  let best: { startHour: number; endHour: number; minutes: number } | null = null;
  for (let start = 0; start + width <= 24; start++) {
    const minutes = byHour.slice(start, start + width).reduce((a, b) => a + b, 0);
    if (minutes > 0 && (best === null || minutes > best.minutes)) {
      best = { startHour: start, endHour: start + width, minutes };
    }
  }
  return best;
}

export function roundRating(value: number | null): number | null {
  return value === null ? null : Math.round(value * 10) / 10;
}

function buildAchievements(raw: StatsRaw, streak: number): StatsAchievement[] {
  const unlockedAt = new Map(raw.unlocked.map((a) => [a.code, a.unlockedAt]));
  return ACHIEVEMENTS.map((def) => {
    const when = unlockedAt.get(def.code) ?? null;
    return {
      code: def.code,
      name: def.name,
      description: def.description,
      icon: def.icon,
      unlocked: when !== null,
      unlockedAt: when ? when.toISOString() : null,
      progress: achievementProgress(def.code, {
        totalSessions: raw.totals.sessions,
        totalMinutes: raw.totals.minutes,
        streak,
        unlocked: when !== null,
      }),
    };
  });
}

export function buildStats(raw: StatsRaw): StatsResponse {
  const { profile, today } = raw;
  const level = progressInLevel(profile.xp);
  const streak = displayStreak(profile, today);
  const summary = summarizeDays(raw.days, today);
  return {
    day: today,
    profile: {
      xp: profile.xp,
      level: level.level,
      xpToNext: xpToNext(profile.xp),
      levelProgress: { current: level.current, needed: level.needed, fraction: level.fraction },
      streak,
      bestStreak: profile.bestStreak,
      lastStudyDay: profile.lastStudyDay,
    },
    today: { ...summary.today, xp: raw.xpToday.sessions + raw.xpToday.claims },
    week: {
      start: summary.week.start,
      minutes: summary.week.minutes,
      goalMinutes: raw.subjects.reduce((total, s) => total + s.weeklyGoal, 0),
    },
    month: summary.month,
    avgRating: roundRating(raw.avgRating),
    bestHours: bestWindow(raw.hours),
    heatmapRange: heatmapRange(today),
    heatmap: raw.days,
    bySubject: raw.subjects.map((s) => ({
      subjectId: s.id,
      name: s.name,
      color: s.color,
      minutes: s.weekMinutes,
      weeklyGoal: s.weeklyGoal,
      avgRating: roundRating(s.avgRating),
    })),
    recentSessions: raw.recentSessions,
    achievements: buildAchievements(raw, streak),
  };
}
