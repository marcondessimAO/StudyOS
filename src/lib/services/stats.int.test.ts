import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { makeSession, makeSubject, setProfile } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { getStats } from "./stats";

const TZ = "America/Sao_Paulo";
// Domingo, 29/11/2026, 12:00 em São Paulo. Semana: segunda 23/11 a domingo 29/11.
const NOW = new Date("2026-11-29T15:00:00.000Z");
const TODAY = "2026-11-29";
const sp = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);

let backend = 0;
let infra = 0;

beforeAll(async () => {
  await resetDatabase();
  backend = (await makeSubject({ name: "Backend", color: "#8b5cf6", weeklyGoal: 360 })).id;
  infra = (await makeSubject({ name: "Infra", color: "#3b82f6", weeklyGoal: 240 })).id;
  // a, b: hoje. c: segunda desta semana. d: domingo passado às 23:30 em SP (já segunda em UTC).
  // e: 15/10 (no heatmap, fora dos 30 dias). f: agosto (fora do heatmap).
  await makeSession(backend, { endedAt: sp(TODAY, "09:30"), minutes: 60, rating: 5, xp: 104, topic: "a" });
  await makeSession(infra, { endedAt: sp(TODAY, "10:35"), minutes: 35, rating: 3, xp: 35, topic: "b" });
  await makeSession(backend, {
    endedAt: sp("2026-11-23", "20:30"),
    minutes: 30,
    rating: 4,
    xp: 56,
    topic: "c",
  });
  await makeSession(backend, {
    endedAt: sp("2026-11-22", "23:30"),
    minutes: 45,
    rating: 2,
    xp: 36,
    topic: "d",
  });
  await makeSession(infra, {
    endedAt: sp("2026-10-15", "15:00"),
    minutes: 50,
    rating: 3,
    xp: 50,
    topic: "e",
  });
  await makeSession(backend, {
    endedAt: sp("2026-08-01", "15:00"),
    minutes: 30,
    rating: 3,
    xp: 30,
    topic: "f",
  });
  await prisma.questClaim.create({ data: { day: TODAY, code: "study_30", xp: 25 } });
  await prisma.questClaim.create({ data: { day: "2026-11-23", code: "study_30", xp: 25 } });
  await prisma.achievement.create({
    data: { code: "first_session", unlockedAt: new Date("2026-08-01T18:00:00Z") },
  });
  await setProfile({ xp: 500, streak: 2, bestStreak: 5, lastStudyDay: TODAY });
});

describe("getStats", () => {
  it("heatmap por dia no fuso do app (23:30 de domingo em SP conta no domingo)", async () => {
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.day).toBe(TODAY);
    expect(stats.heatmapRange).toEqual({ from: "2026-09-07", to: TODAY });
    expect(stats.heatmap).toEqual([
      { day: "2026-10-15", minutes: 50, sessions: 1 },
      { day: "2026-11-22", minutes: 45, sessions: 1 },
      { day: "2026-11-23", minutes: 30, sessions: 1 },
      { day: TODAY, minutes: 95, sessions: 2 },
    ]);
  });

  it("hoje (com XP de sessões e coletas), semana contra as metas e mês", async () => {
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.today).toEqual({ minutes: 95, sessions: 2, xp: 104 + 35 + 25 });
    expect(stats.week).toEqual({ start: "2026-11-23", minutes: 125, goalMinutes: 600 });
    expect(stats.month).toEqual({ minutes: 170 });
  });

  it("aproveitamento médio e melhor faixa de 3 h nos últimos 30 dias", async () => {
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.avgRating).toBe(3.5); // a(5), b(3), c(4), d(2)
    // Início: a 08:30 (60), b 10:00 (35), c 20:00 (30), d 22:45 (45) → 08h–11h = 95.
    expect(stats.bestHours).toEqual({ startHour: 8, endHour: 11, minutes: 95 });
  });

  it("metas por matéria: minutos da semana e nota média de 30 dias", async () => {
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.bySubject).toEqual([
      { subjectId: backend, name: "Backend", color: "#8b5cf6", minutes: 90, weeklyGoal: 360, avgRating: 3.7 },
      { subjectId: infra, name: "Infra", color: "#3b82f6", minutes: 35, weeklyGoal: 240, avgRating: 3 },
    ]);
  });

  it("últimas 4 sessões com a matéria", async () => {
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.recentSessions.map((s) => s.topic)).toEqual(["b", "a", "c", "d"]);
    expect(stats.recentSessions[0].subject).toEqual({ id: infra, name: "Infra", color: "#3b82f6" });
  });

  it("perfil e conquistas com progresso", async () => {
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.profile).toMatchObject({ xp: 500, level: 3, xpToNext: 100, streak: 2, bestStreak: 5 });
    expect(stats.achievements.find((a) => a.code === "first_session")).toMatchObject({
      unlocked: true,
      unlockedAt: "2026-08-01T18:00:00.000Z",
    });
    expect(stats.achievements.find((a) => a.code === "hours_10")?.progress).toEqual({
      current: 250,
      target: 600,
      fraction: 250 / 600,
    });
  });

  it("streak exibido 0 quando o último estudo foi antes de ontem, sem gravar", async () => {
    await setProfile({ lastStudyDay: "2026-11-26" });
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.profile.streak).toBe(0);
    expect((await prisma.profile.findUniqueOrThrow({ where: { id: 1 } })).streak).toBe(2);
    await setProfile({ lastStudyDay: TODAY });
  });
});

describe("getStats com o banco vazio", () => {
  it("devolve zeros e nulos sem erro", async () => {
    await resetDatabase();
    const stats = await getStats(prisma, { now: NOW, tz: TZ });
    expect(stats.profile).toMatchObject({ xp: 0, level: 1, streak: 0, bestStreak: 0, lastStudyDay: null });
    expect(stats.today).toEqual({ minutes: 0, sessions: 0, xp: 0 });
    expect(stats.heatmap).toEqual([]);
    expect(stats.avgRating).toBeNull();
    expect(stats.bestHours).toBeNull();
    expect(stats.bySubject).toEqual([]);
    expect(stats.achievements.every((a) => !a.unlocked)).toBe(true);
  });
});
