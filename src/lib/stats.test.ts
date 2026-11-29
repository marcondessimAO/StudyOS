import { describe, expect, it } from "vitest";
import {
  bestWindow,
  buildStats,
  heatmapRange,
  recentRange,
  roundRating,
  summarizeDays,
  type StatsRaw,
} from "./stats";

describe("heatmapRange", () => {
  it("12 semanas completas: da segunda-feira 11 semanas antes até hoje", () => {
    expect(heatmapRange("2026-11-29")).toEqual({ from: "2026-09-07", to: "2026-11-29" }); // domingo
    expect(heatmapRange("2026-11-23")).toEqual({ from: "2026-09-07", to: "2026-11-23" }); // segunda
    expect(heatmapRange("2026-11-30")).toEqual({ from: "2026-09-14", to: "2026-11-30" });
  });
});

describe("recentRange", () => {
  it("30 dias contando hoje", () => {
    expect(recentRange("2026-11-29")).toEqual({ from: "2026-10-31", to: "2026-11-29" });
  });
});

describe("summarizeDays", () => {
  const rows = [
    { day: "2026-10-31", minutes: 100, sessions: 2 },
    { day: "2026-11-01", minutes: 50, sessions: 1 },
    { day: "2026-11-22", minutes: 40, sessions: 1 },
    { day: "2026-11-23", minutes: 60, sessions: 2 },
    { day: "2026-11-29", minutes: 95, sessions: 2 },
  ];

  it("separa hoje, semana (segunda a hoje) e mês civil", () => {
    expect(summarizeDays(rows, "2026-11-29")).toEqual({
      today: { minutes: 95, sessions: 2 },
      week: { start: "2026-11-23", minutes: 155 },
      month: { minutes: 245 },
    });
  });

  it("dia sem estudo tem zeros", () => {
    expect(summarizeDays([], "2026-11-29")).toEqual({
      today: { minutes: 0, sessions: 0 },
      week: { start: "2026-11-23", minutes: 0 },
      month: { minutes: 0 },
    });
  });
});

describe("bestWindow", () => {
  it("acha a faixa de 3 h com mais minutos (hora de início das sessões)", () => {
    const rows = [
      { hour: 8, minutes: 120 },
      { hour: 19, minutes: 100 },
      { hour: 20, minutes: 200 },
      { hour: 21, minutes: 50 },
    ];
    expect(bestWindow(rows)).toEqual({ startHour: 19, endHour: 22, minutes: 350 });
  });

  it("em empate fica com a faixa mais cedo e não atravessa a meia-noite", () => {
    expect(
      bestWindow([
        { hour: 7, minutes: 60 },
        { hour: 15, minutes: 60 },
      ]),
    ).toEqual({
      startHour: 5,
      endHour: 8,
      minutes: 60,
    });
    expect(bestWindow([{ hour: 23, minutes: 30 }])).toEqual({ startHour: 21, endHour: 24, minutes: 30 });
  });

  it("sem sessões devolve null", () => {
    expect(bestWindow([])).toBeNull();
  });
});

describe("roundRating", () => {
  it("arredonda para uma casa decimal", () => {
    expect(roundRating(3.94)).toBe(3.9);
    expect(roundRating(3.95)).toBe(4);
    expect(roundRating(4)).toBe(4);
    expect(roundRating(null)).toBeNull();
  });
});

describe("buildStats", () => {
  const raw: StatsRaw = {
    today: "2026-11-29",
    profile: { xp: 1250, streak: 8, bestStreak: 12, lastStudyDay: "2026-11-28" },
    days: [
      { day: "2026-11-23", minutes: 60, sessions: 2 },
      { day: "2026-11-29", minutes: 95, sessions: 2 },
    ],
    hours: [
      { hour: 19, minutes: 100 },
      { hour: 20, minutes: 200 },
    ],
    xpToday: { sessions: 140, claims: 25 },
    avgRating: 3.94,
    subjects: [
      { id: 1, name: "Backend", color: "#8b5cf6", weeklyGoal: 360, weekMinutes: 155, avgRating: 4.25 },
      { id: 2, name: "Infra", color: "#3b82f6", weeklyGoal: 240, weekMinutes: 0, avgRating: null },
    ],
    recentSessions: [],
    totals: { sessions: 30, minutes: 2540 },
    unlocked: [{ code: "first_session", unlockedAt: new Date("2026-10-01T12:00:00Z") }],
  };

  it("monta o perfil com nível, progresso e streak exibido", () => {
    expect(buildStats(raw).profile).toEqual({
      xp: 1250,
      level: 5,
      xpToNext: 250,
      levelProgress: { current: 250, needed: 500, fraction: 0.5 },
      streak: 8,
      bestStreak: 12,
      lastStudyDay: "2026-11-28",
    });
  });

  it("streak exibido é 0 quando o último dia de estudo é anterior a ontem (sem mexer no bestStreak)", () => {
    const stats = buildStats({ ...raw, profile: { ...raw.profile, lastStudyDay: "2026-11-26" } });
    expect(stats.profile.streak).toBe(0);
    expect(stats.profile.bestStreak).toBe(12);
  });

  it("hoje, semana contra a soma das metas, mês, aproveitamento e melhor faixa", () => {
    const stats = buildStats(raw);
    expect(stats.day).toBe("2026-11-29");
    expect(stats.today).toEqual({ minutes: 95, sessions: 2, xp: 165 });
    expect(stats.week).toEqual({ start: "2026-11-23", minutes: 155, goalMinutes: 600 });
    expect(stats.month).toEqual({ minutes: 155 });
    expect(stats.avgRating).toBe(3.9);
    expect(stats.bestHours).toEqual({ startHour: 18, endHour: 21, minutes: 300 });
  });

  it("heatmap com os dias de estudo e o intervalo coberto", () => {
    const stats = buildStats(raw);
    expect(stats.heatmapRange).toEqual({ from: "2026-09-07", to: "2026-11-29" });
    expect(stats.heatmap).toEqual(raw.days);
  });

  it("metas por matéria", () => {
    expect(buildStats(raw).bySubject).toEqual([
      { subjectId: 1, name: "Backend", color: "#8b5cf6", minutes: 155, weeklyGoal: 360, avgRating: 4.3 },
      { subjectId: 2, name: "Infra", color: "#3b82f6", minutes: 0, weeklyGoal: 240, avgRating: null },
    ]);
  });

  it("catálogo completo de conquistas com desbloqueio e progresso", () => {
    const achievements = buildStats(raw).achievements;
    expect(achievements).toHaveLength(10);
    expect(achievements[0]).toEqual({
      code: "first_session",
      name: "Primeiro passo",
      description: "Completar a primeira sessão.",
      icon: "01",
      unlocked: true,
      unlockedAt: "2026-10-01T12:00:00.000Z",
      progress: { current: 1, target: 1, fraction: 1 },
    });
    expect(achievements.find((a) => a.code === "hours_50")).toMatchObject({
      unlocked: false,
      unlockedAt: null,
      progress: { current: 2540, target: 3000 },
    });
    expect(achievements.find((a) => a.code === "streak_30")?.progress).toEqual({
      current: 8,
      target: 30,
      fraction: 8 / 30,
    });
  });
});
