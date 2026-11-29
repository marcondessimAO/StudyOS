/**
 * Missões do dia (docs/04-api.md e 05-gamificacao.md). O progresso é derivado das sessões de hoje;
 * só a coleta grava algo (QuestClaim, único por dia e código).
 */
import type { PrismaClient } from "@prisma/client";
import { levelFromXp } from "../gamification";
import { ApiError } from "../http";
import { QUESTS, claimError, questProgress, type QuestItem } from "../quests";
import { addDays, appTz, dayKey, startOfDay, type DayKey } from "../time";
import { isUniqueViolation } from "./prisma-errors";

type Db = Pick<PrismaClient, "studySession" | "questClaim">;

export interface QuestOptions {
  now?: Date;
  tz?: string;
}

export interface QuestsResponse {
  day: DayKey;
  /** Próxima meia-noite no fuso do app (as missões renovam). */
  resetsAt: string;
  items: QuestItem[];
}

export interface ClaimResult {
  xpGained: number;
  xpBefore: number;
  xpTotal: number;
  levelBefore: number;
  level: number;
  levelUp: boolean;
}

const alreadyClaimed = () => new ApiError(409, "conflict", "Missão já coletada hoje.");

async function dayData(db: Db, day: DayKey, tz: string) {
  const range = { gte: startOfDay(day, tz), lt: startOfDay(addDays(day, 1), tz) };
  const [sessions, claims] = await Promise.all([
    db.studySession.findMany({
      where: { endedAt: range },
      select: { minutes: true, rating: true, summary: true },
    }),
    db.questClaim.findMany({ where: { day }, select: { code: true } }),
  ]);
  return { sessions, claims };
}

export async function getQuests(
  db: PrismaClient,
  { now = new Date(), tz = appTz() }: QuestOptions = {},
): Promise<QuestsResponse> {
  const day = dayKey(now, tz);
  const { sessions, claims } = await dayData(db, day, tz);
  return {
    day,
    resetsAt: startOfDay(addDays(day, 1), tz).toISOString(),
    items: questProgress(sessions, claims),
  };
}

/**
 * Coleta uma missão de hoje: grava o QuestClaim e soma o XP ao Profile na mesma transação.
 * A unicidade (day, code) do banco impede coleta dupla mesmo com requisições simultâneas.
 */
export async function claimQuest(
  db: PrismaClient,
  code: string,
  { now = new Date(), tz = appTz() }: QuestOptions = {},
): Promise<ClaimResult> {
  const quest = QUESTS.find((q) => q.code === code);
  if (!quest) throw new ApiError(404, "not_found", "Missão não encontrada.");
  const day = dayKey(now, tz);

  try {
    return await db.$transaction(async (tx) => {
      const { sessions, claims } = await dayData(tx, day, tz);
      const progress =
        questProgress(sessions, claims).find((item) => item.code === quest.code)?.progress ?? 0;
      const error = claimError(quest.code, progress, claims);
      if (error === "already_claimed") throw alreadyClaimed();
      if (error === "not_complete")
        throw new ApiError(400, "invalid_input", "Missão ainda não está completa.");

      await tx.questClaim.create({ data: { day, code: quest.code, xp: quest.xp } });
      const profile = await tx.profile.upsert({
        where: { id: 1 },
        update: { xp: { increment: quest.xp } },
        create: { id: 1, xp: quest.xp },
        select: { xp: true },
      });
      const xpBefore = profile.xp - quest.xp;
      const levelBefore = levelFromXp(xpBefore);
      const level = levelFromXp(profile.xp);
      return {
        xpGained: quest.xp,
        xpBefore,
        xpTotal: profile.xp,
        levelBefore,
        level,
        levelUp: level > levelBefore,
      };
    });
  } catch (error) {
    // Outra requisição coletou ao mesmo tempo: a unicidade (day, code) recusou esta.
    if (isUniqueViolation(error)) throw alreadyClaimed();
    throw error;
  }
}
