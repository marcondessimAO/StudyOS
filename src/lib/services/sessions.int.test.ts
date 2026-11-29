import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { SessionCreateInput } from "@/lib/validation";
import { getProfile, makeSession, makeSubject, setProfile } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { finishSession } from "./sessions";

const TZ = "America/Sao_Paulo";
// Terça-feira, 24/11/2026, 20:00 em São Paulo. A semana começa na segunda 23/11.
const NOW = new Date("2026-11-24T23:00:00.000Z");
const TODAY = "2026-11-24";
const YESTERDAY = "2026-11-23";
const TWO_DAYS_AGO = "2026-11-22";
const noLuck = () => 0.99;

/** Instante de um horário local em São Paulo (UTC−3). */
const sp = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);

function input(subjectId: number, over: Partial<SessionCreateInput> = {}): SessionCreateInput {
  return {
    subjectId,
    topic: "Tópico",
    kind: "estudo",
    startedAt: sp(TODAY, "18:30"),
    endedAt: sp(TODAY, "19:00"),
    pausedSeconds: 0,
    rating: 3,
    summary: "",
    ...over,
  };
}

const finish = (data: SessionCreateInput, random = noLuck) =>
  finishSession(prisma, data, { now: NOW, tz: TZ, random });

beforeEach(async () => {
  await resetDatabase();
});

describe("finishSession", () => {
  it("reproduz o exemplo do doc 04: 63 min, nota 4, primeira do dia, 980 → 1076 (level up), streak 7 → 8", async () => {
    const backend = await makeSubject({ name: "Backend", weeklyGoal: 360 });
    await makeSession(backend.id, { endedAt: sp(YESTERDAY, "10:00"), minutes: 125, xp: 145 });
    await makeSession(backend.id, { endedAt: sp(YESTERDAY, "15:00"), minutes: 125, xp: 125 });
    await setProfile({ xp: 980, streak: 7, bestStreak: 7, lastStudyDay: YESTERDAY });
    await prisma.achievement.createMany({ data: [{ code: "first_session" }, { code: "streak_3" }] });

    const result = await finish(
      input(backend.id, {
        topic: "Índices no PostgreSQL",
        kind: "pratica",
        startedAt: sp(TODAY, "18:50"),
        endedAt: sp(TODAY, "19:55"),
        pausedSeconds: 120,
        rating: 4,
        summary: "Entendi quando usar índice composto.",
      }),
    );

    expect(result.session).toEqual({ id: expect.any(Number), minutes: 63, xp: 96 });
    expect(result.reward).toEqual({
      xpBefore: 980,
      xpGained: 96,
      base: { minutes: 63, multiplier: 1.2, xp: 76 },
      bonuses: [{ code: "first_of_day", xp: 20 }],
      xpTotal: 1076,
      levelBefore: 4,
      level: 5,
      levelUp: true,
      streak: 8,
      streakIncreased: true,
      streakBefore: 7,
      newAchievements: ["streak_7"],
      subjectWeek: { minutesBefore: 250, minutes: 313, goal: 360 },
      // 63 min com nota 4 também completa "Sessão de qualidade" (doc 05): o exemplo do doc 04 foi corrigido.
      questsCompleted: ["study_30", "quality_session"],
    });

    expect(await getProfile()).toMatchObject({ xp: 1076, streak: 8, bestStreak: 8, lastStudyDay: TODAY });
    const saved = await prisma.studySession.findUniqueOrThrow({ where: { id: result.session.id } });
    expect(saved).toMatchObject({ minutes: 63, xp: 96, bonusXp: 20, rating: 4, kind: "pratica" });
    const achievement = await prisma.achievement.findUnique({ where: { code: "streak_7" } });
    expect(achievement?.unlockedAt.toISOString()).toBe(NOW.toISOString());
  });

  it("segunda sessão do dia: sem first_of_day, streak inalterado, missão de 30 min completa", async () => {
    const s = await makeSubject({ weeklyGoal: 120 });
    await makeSession(s.id, { endedAt: sp(TODAY, "08:20"), minutes: 20, xp: 40 });
    await setProfile({ xp: 40, streak: 1, bestStreak: 1, lastStudyDay: TODAY });
    await prisma.achievement.create({ data: { code: "first_session" } });

    const { reward } = await finish(input(s.id, { rating: 3 }));

    expect(reward).toMatchObject({
      xpBefore: 40,
      xpGained: 30,
      bonuses: [],
      xpTotal: 70,
      streak: 1,
      streakBefore: 1,
      streakIncreased: false,
      newAchievements: [],
      subjectWeek: { minutesBefore: 20, minutes: 50, goal: 120 },
      questsCompleted: ["study_30"],
    });
  });

  it("primeira do dia com o streak quebrado: streak reinicia em 1 (exibido antes = 0) e bestStreak fica", async () => {
    const s = await makeSubject();
    await setProfile({ xp: 500, streak: 5, bestStreak: 9, lastStudyDay: "2026-11-20" });

    const { reward } = await finish(
      input(s.id, { startedAt: sp(TODAY, "18:40"), endedAt: sp(TODAY, "19:00") }),
    );

    expect(reward.bonuses).toEqual([{ code: "first_of_day", xp: 20 }]);
    expect(reward).toMatchObject({ streakBefore: 0, streak: 1, streakIncreased: true, xpTotal: 540 });
    expect(await getProfile()).toMatchObject({ streak: 1, bestStreak: 9, lastStudyDay: TODAY });
  });

  it("sessão com menos de 10 min rende XP mas não mexe no streak", async () => {
    const s = await makeSubject();
    await setProfile({ xp: 100, streak: 2, bestStreak: 2, lastStudyDay: YESTERDAY });

    const { reward } = await finish(
      input(s.id, { startedAt: sp(TODAY, "18:51"), endedAt: sp(TODAY, "19:00"), rating: 5 }),
    );

    // round(9 × 1.4) = 13, mais 20 da primeira do dia.
    expect(reward).toMatchObject({
      xpGained: 33,
      xpTotal: 133,
      streak: 2,
      streakBefore: 2,
      streakIncreased: false,
    });
    expect(await getProfile()).toMatchObject({ streak: 2, lastStudyDay: YESTERDAY });
  });

  it("sessão retroativa (dia anterior ao lastStudyDay) grava e recalcula o perfil do zero", async () => {
    const s = await makeSubject();
    await makeSession(s.id, { endedAt: sp(TWO_DAYS_AGO, "15:00"), minutes: 30, xp: 50 });
    await makeSession(s.id, { endedAt: sp(TODAY, "09:00"), minutes: 30, xp: 50 });
    await setProfile({ xp: 100, streak: 1, bestStreak: 1, lastStudyDay: TODAY });

    const { reward } = await finish(
      input(s.id, { startedAt: sp(YESTERDAY, "15:00"), endedAt: sp(YESTERDAY, "15:40"), rating: 3 }),
    );

    // 40 min nota 3 = 40 + 20 (primeira de ontem). Recalculado: 22, 23 e 24 seguidos → streak 3.
    expect(reward).toMatchObject({
      xpGained: 60,
      xpTotal: 160,
      streak: 3,
      streakBefore: 1,
      streakIncreased: true,
    });
    expect(reward.questsCompleted).toEqual([]);
    expect(await getProfile()).toMatchObject({ xp: 160, streak: 3, bestStreak: 3, lastStudyDay: TODAY });
  });

  it("lucky_double dobra a base e fica gravado em bonusXp", async () => {
    const s = await makeSubject();
    await makeSession(s.id, { endedAt: sp(TODAY, "08:00"), minutes: 15, xp: 35 });
    await setProfile({ xp: 35, streak: 1, bestStreak: 1, lastStudyDay: TODAY });

    const result = await finish(input(s.id, { rating: 3 }), () => 0.05);

    expect(result.reward.bonuses).toEqual([{ code: "lucky_double", xp: 30 }]);
    expect(result.session.xp).toBe(60);
    const saved = await prisma.studySession.findUniqueOrThrow({ where: { id: result.session.id } });
    expect(saved.bonusXp).toBe(30);
  });

  it("banco vazio: cria o perfil, desbloqueia first_session uma única vez", async () => {
    const s = await makeSubject();
    const first = await finish(
      input(s.id, { startedAt: sp(TODAY, "06:00"), endedAt: sp(TODAY, "06:45"), rating: 5 }),
    );
    expect(first.reward.xpBefore).toBe(0);
    expect(first.reward.newAchievements).toEqual(["first_session", "early_bird", "perfect_focus"]);

    const second = await finish(input(s.id));
    expect(second.reward.newAchievements).toEqual([]);
    expect(await prisma.achievement.count()).toBe(3);
  });

  it("subjectWeek só conta a semana da sessão e a própria matéria", async () => {
    const s = await makeSubject({ weeklyGoal: 300 });
    const other = await makeSubject();
    await makeSession(s.id, { endedAt: sp(TWO_DAYS_AGO, "15:00"), minutes: 90 }); // semana anterior
    await makeSession(other.id, { endedAt: sp(YESTERDAY, "15:00"), minutes: 45 }); // outra matéria
    await makeSession(s.id, { endedAt: sp(YESTERDAY, "16:00"), minutes: 25 });

    const { reward } = await finish(input(s.id));
    expect(reward.subjectWeek).toEqual({ minutesBefore: 25, minutes: 55, goal: 300 });
  });

  it("404 se a matéria não existe (nada é gravado)", async () => {
    await expect(finish(input(999))).rejects.toMatchObject({ status: 404, code: "not_found" });
    expect(await prisma.studySession.count()).toBe(0);
  });

  it("400 com duração inválida (antes de abrir a transação)", async () => {
    const s = await makeSubject();
    await expect(
      finish(input(s.id, { startedAt: sp(TODAY, "19:00"), endedAt: sp(TODAY, "19:00") })),
    ).rejects.toMatchObject({ status: 400, code: "invalid_input" });
  });
});
