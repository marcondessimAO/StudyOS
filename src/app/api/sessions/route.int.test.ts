import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { apiRequest } from "@/test/request";
import { makeSubject } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { POST } from "./route";

const MIN = 60_000;
let subjectId = 0;

beforeEach(async () => {
  await resetDatabase();
  subjectId = (await makeSubject({ name: "Backend", weeklyGoal: 360 })).id;
});

/** Sessão de 20 min terminando há 1 min (menos de 25 min: o lucky_double nem sorteia). */
function body(over: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    subjectId,
    topic: "Índices no PostgreSQL",
    kind: "pratica",
    startedAt: new Date(now - 21 * MIN).toISOString(),
    endedAt: new Date(now - MIN).toISOString(),
    pausedSeconds: 0,
    rating: 3,
    summary: "Entendi quando usar índice composto.",
    ...over,
  };
}

const post = async (payload: unknown, opts: { auth?: boolean; origin?: string | null } = {}) =>
  POST(await apiRequest("/api/sessions", { method: "POST", body: payload, ...opts }));

describe("POST /api/sessions", () => {
  it("201 com session e reward no formato do doc 04", async () => {
    const res = await post(body());
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.session).toEqual({ id: expect.any(Number), minutes: 20, xp: 40 });
    expect(Object.keys(data.reward).sort()).toEqual(
      [
        "xpBefore",
        "xpGained",
        "base",
        "bonuses",
        "xpTotal",
        "levelBefore",
        "level",
        "levelUp",
        "streak",
        "streakIncreased",
        "streakBefore",
        "newAchievements",
        "subjectWeek",
        "questsCompleted",
      ].sort(),
    );
    expect(data.reward).toMatchObject({
      xpBefore: 0,
      xpGained: 40,
      base: { minutes: 20, multiplier: 1, xp: 20 },
      bonuses: [{ code: "first_of_day", xp: 20 }],
      xpTotal: 40,
      streak: 1,
      streakIncreased: true,
      newAchievements: expect.arrayContaining(["first_session"]),
      subjectWeek: { minutesBefore: 0, minutes: 20, goal: 360 },
    });
    expect(await prisma.studySession.count()).toBe(1);
  });

  it("os minutos vêm do servidor: campos extras como minutes e xp são ignorados", async () => {
    const res = await post(body({ minutes: 999, xp: 999999 }));
    expect((await res.json()).session).toMatchObject({ minutes: 20, xp: 40 });
  });

  it("aplica pausedSeconds no cálculo", async () => {
    const res = await post(body({ pausedSeconds: 300 }));
    expect((await res.json()).session.minutes).toBe(15);
  });

  it.each([
    ["nota 6", { rating: 6 }],
    ["nota 0", { rating: 0 }],
    ["nota fracionária", { rating: 3.5 }],
    ["tipo desconhecido", { kind: "aula" }],
    ["tópico com 121 caracteres", { topic: "x".repeat(121) }],
    ["resumo com 501 caracteres", { summary: "x".repeat(501) }],
    ["sem subjectId", { subjectId: undefined }],
    ["data fora do formato ISO", { startedAt: "ontem" }],
    ["pausedSeconds negativo", { pausedSeconds: -1 }],
  ])("400 com %s", async (_label, over) => {
    const res = await post(body(over));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_input");
  });

  it("400 com endedAt igual ou antes de startedAt", async () => {
    const t = new Date(Date.now() - 10 * MIN).toISOString();
    expect((await post(body({ startedAt: t, endedAt: t }))).status).toBe(400);
  });

  it("400 com sessão de mais de 12 h líquidas", async () => {
    const now = Date.now();
    const res = await post(
      body({
        startedAt: new Date(now - (12 * 60 + 2) * MIN).toISOString(),
        endedAt: new Date(now - MIN).toISOString(),
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain("12 h");
  });

  it("400 com endedAt no futuro (além da tolerância de 2 min)", async () => {
    const now = Date.now();
    const res = await post(
      body({
        startedAt: new Date(now - 20 * MIN).toISOString(),
        endedAt: new Date(now + 5 * MIN).toISOString(),
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain("futuro");
  });

  it("400 com menos de 1 min líquido", async () => {
    const now = Date.now();
    const res = await post(
      body({
        startedAt: new Date(now - 90_000).toISOString(),
        endedAt: new Date(now - 60_000).toISOString(),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("404 com matéria inexistente", async () => {
    const res = await post(body({ subjectId: 999 }));
    expect(res.status).toBe(404);
    expect(await prisma.studySession.count()).toBe(0);
  });

  it("401 sem cookie e 403 sem Origin ou com Origin de outro site", async () => {
    expect((await post(body(), { auth: false })).status).toBe(401);
    expect((await post(body(), { origin: null })).status).toBe(403);
    expect((await post(body(), { origin: "https://evil.com" })).status).toBe(403);
    expect(await prisma.studySession.count()).toBe(0);
  });
});
