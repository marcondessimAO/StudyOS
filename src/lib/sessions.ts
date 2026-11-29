/**
 * Regras puras de finalizar sessão: duração líquida (docs/03 e 04) e montagem do reward (docs/04).
 */
import { levelFromXp, type Bonus, type ProfileSnapshot, type SessionXp } from "./gamification";

export const MAX_SESSION_MINUTES = 12 * 60;
export const FUTURE_TOLERANCE_MS = 2 * 60_000;
const MINUTE_MS = 60_000;

export interface SessionTimingInput {
  startedAt: Date;
  endedAt: Date;
  pausedSeconds: number;
}

export type SessionTiming = { ok: true; minutes: number } | { ok: false; message: string };

/**
 * Minutos líquidos = round((endedAt − startedAt − pausas) / 1 min). Valida: fim depois do início,
 * fim no máximo 2 min no futuro, duração líquida entre 1 min e 12 h.
 */
export function sessionMinutes(
  { startedAt, endedAt, pausedSeconds }: SessionTimingInput,
  now: Date,
): SessionTiming {
  const start = startedAt.getTime();
  const end = endedAt.getTime();
  if (end <= start) return { ok: false, message: "endedAt deve ser depois de startedAt." };
  if (end > now.getTime() + FUTURE_TOLERANCE_MS) {
    return { ok: false, message: "endedAt não pode estar no futuro." };
  }
  const netMs = end - start - pausedSeconds * 1000;
  if (netMs < MINUTE_MS) return { ok: false, message: "A duração líquida mínima é 1 min." };
  if (netMs > MAX_SESSION_MINUTES * MINUTE_MS) {
    return { ok: false, message: "A duração líquida máxima é 12 h." };
  }
  return { ok: true, minutes: Math.round(netMs / MINUTE_MS) };
}

/** Resposta `reward` de POST /api/sessions (docs/04-api.md). */
export interface Reward {
  xpBefore: number;
  xpGained: number;
  base: { minutes: number; multiplier: number; xp: number };
  bonuses: Bonus[];
  xpTotal: number;
  levelBefore: number;
  level: number;
  levelUp: boolean;
  streak: number;
  streakIncreased: boolean;
  streakBefore: number;
  newAchievements: string[];
  subjectWeek: { minutesBefore: number; minutes: number; goal: number };
  questsCompleted: string[];
}

export interface RewardInput {
  xpBefore: number;
  gained: SessionXp;
  minutes: number;
  /** Streak exibido antes da sessão (displayStreak). */
  streakBefore: number;
  /** Perfil depois da sessão (incremental ou recalculado). */
  after: ProfileSnapshot;
  newAchievements: string[];
  /** Minutos da matéria na semana da sessão, antes dela, e a meta semanal. */
  subjectWeek: { minutesBefore: number; goal: number };
  questsCompleted: string[];
}

export function buildReward(input: RewardInput): Reward {
  const { xpBefore, gained, minutes, streakBefore, after, subjectWeek } = input;
  const levelBefore = levelFromXp(xpBefore);
  const level = levelFromXp(after.xp);
  return {
    xpBefore,
    xpGained: gained.total,
    base: { minutes, multiplier: gained.multiplier, xp: gained.base },
    bonuses: gained.bonuses,
    xpTotal: after.xp,
    levelBefore,
    level,
    levelUp: level > levelBefore,
    streak: after.streak,
    streakIncreased: after.streak > streakBefore,
    streakBefore,
    newAchievements: input.newAchievements,
    subjectWeek: {
      minutesBefore: subjectWeek.minutesBefore,
      minutes: subjectWeek.minutesBefore + minutes,
      goal: subjectWeek.goal,
    },
    questsCompleted: input.questsCompleted,
  };
}
