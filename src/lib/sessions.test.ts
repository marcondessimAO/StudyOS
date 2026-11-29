import { describe, expect, it } from "vitest";
import { buildReward, sessionMinutes } from "./sessions";

const NOW = new Date("2026-11-23T15:00:00.000Z");
const at = (iso: string) => new Date(iso);

describe("sessionMinutes", () => {
  it("calcula round((fim − início − pausas) / 1 min) — exemplo do doc 04 (65 min − 2 min = 63)", () => {
    const result = sessionMinutes(
      { startedAt: at("2026-11-23T13:00:00Z"), endedAt: at("2026-11-23T14:05:00Z"), pausedSeconds: 120 },
      NOW,
    );
    expect(result).toEqual({ ok: true, minutes: 63 });
  });

  it("arredonda segundos: 1 min 29 s → 1; 1 min 30 s → 2", () => {
    const start = at("2026-11-23T13:00:00Z");
    expect(
      sessionMinutes({ startedAt: start, endedAt: at("2026-11-23T13:01:29Z"), pausedSeconds: 0 }, NOW),
    ).toEqual({
      ok: true,
      minutes: 1,
    });
    expect(
      sessionMinutes({ startedAt: start, endedAt: at("2026-11-23T13:01:30Z"), pausedSeconds: 0 }, NOW),
    ).toEqual({
      ok: true,
      minutes: 2,
    });
  });

  it("aceita exatamente 1 min e exatamente 12 h líquidas", () => {
    const start = at("2026-11-23T02:00:00Z");
    expect(
      sessionMinutes({ startedAt: start, endedAt: at("2026-11-23T02:01:00Z"), pausedSeconds: 0 }, NOW),
    ).toEqual({
      ok: true,
      minutes: 1,
    });
    expect(
      sessionMinutes({ startedAt: start, endedAt: at("2026-11-23T14:00:00Z"), pausedSeconds: 0 }, NOW),
    ).toEqual({
      ok: true,
      minutes: 720,
    });
  });

  it.each([
    ["fim igual ao início", "2026-11-23T13:00:00Z", "2026-11-23T13:00:00Z", 0, "depois"],
    ["fim antes do início", "2026-11-23T13:00:00Z", "2026-11-23T12:00:00Z", 0, "depois"],
    ["menos de 1 min líquido", "2026-11-23T13:00:00Z", "2026-11-23T13:00:59Z", 0, "1 min"],
    ["pausas comem a sessão", "2026-11-23T13:00:00Z", "2026-11-23T13:10:00Z", 600, "1 min"],
    ["mais de 12 h líquidas", "2026-11-23T02:00:00Z", "2026-11-23T14:00:01Z", 0, "12 h"],
    ["fim mais de 2 min no futuro", "2026-11-23T14:30:00Z", "2026-11-23T15:02:01Z", 0, "futuro"],
  ])("recusa %s", (_label, start, end, paused, fragment) => {
    const result = sessionMinutes({ startedAt: at(start), endedAt: at(end), pausedSeconds: paused }, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(fragment);
  });

  it("tolera relógio do cliente até 2 min adiantado", () => {
    const result = sessionMinutes(
      { startedAt: at("2026-11-23T14:30:00Z"), endedAt: at("2026-11-23T15:02:00Z"), pausedSeconds: 0 },
      NOW,
    );
    expect(result).toEqual({ ok: true, minutes: 32 });
  });

  it("12 h brutas com pausa ficam dentro do limite (o limite é líquido)", () => {
    const result = sessionMinutes(
      { startedAt: at("2026-11-23T02:00:00Z"), endedAt: at("2026-11-23T14:30:00Z"), pausedSeconds: 1800 },
      NOW,
    );
    expect(result).toEqual({ ok: true, minutes: 720 });
  });
});

describe("buildReward", () => {
  it("monta exatamente o exemplo do doc 04", () => {
    const reward = buildReward({
      xpBefore: 980,
      gained: { base: 76, multiplier: 1.2, bonuses: [{ code: "first_of_day", xp: 20 }], total: 96 },
      minutes: 63,
      streakBefore: 7,
      after: { xp: 1076, streak: 8, bestStreak: 8, lastStudyDay: "2026-11-23" },
      newAchievements: ["streak_7"],
      subjectWeek: { minutesBefore: 250, goal: 360 },
      questsCompleted: ["study_30"],
    });
    expect(reward).toEqual({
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
      questsCompleted: ["study_30"],
    });
  });

  it("sem level up nem streak novo", () => {
    const reward = buildReward({
      xpBefore: 100,
      gained: { base: 30, multiplier: 1, bonuses: [], total: 30 },
      minutes: 30,
      streakBefore: 3,
      after: { xp: 130, streak: 3, bestStreak: 5, lastStudyDay: "2026-11-23" },
      newAchievements: [],
      subjectWeek: { minutesBefore: 0, goal: 0 },
      questsCompleted: [],
    });
    expect(reward).toMatchObject({ levelBefore: 2, level: 2, levelUp: false, streakIncreased: false });
  });
});
