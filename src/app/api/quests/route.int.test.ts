import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { apiRequest, routeParams } from "@/test/request";
import { getProfile, makeSession, makeSubject } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { GET } from "./route";
import { POST as claim } from "./[code]/claim/route";

beforeEach(async () => {
  await resetDatabase();
  const s = await makeSubject();
  // 30 min terminando há 1 min: completa study_30.
  await makeSession(s.id, { endedAt: new Date(Date.now() - 60_000), minutes: 30, rating: 3 });
});

type Opts = { auth?: boolean; origin?: string | null };
const post = async (code: string, opts: Opts = {}) =>
  claim(await apiRequest(`/api/quests/${code}/claim`, { method: "POST", ...opts }), routeParams({ code }));

describe("GET /api/quests", () => {
  it("200 com day, resetsAt e as 3 missões", async () => {
    const res = await GET(await apiRequest("/api/quests"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(data.resetsAt).getTime()).toBeGreaterThan(Date.now());
    expect(data.items.map((i: { code: string; status: string }) => [i.code, i.status])).toEqual([
      ["study_30", "claimable"],
      ["two_summaries", "in_progress"],
      ["quality_session", "in_progress"],
    ]);
  });

  it("401 sem cookie", async () => {
    expect((await GET(await apiRequest("/api/quests", { auth: false }))).status).toBe(401);
  });
});

describe("POST /api/quests/:code/claim", () => {
  it("201 no formato do doc 04; a segunda coleta → 409 e o XP entra uma vez", async () => {
    const first = await post("study_30");
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({
      xpGained: 25,
      xpBefore: 0,
      xpTotal: 25,
      levelBefore: 1,
      level: 1,
      levelUp: false,
    });
    const second = await post("study_30");
    expect(second.status).toBe(409);
    expect((await second.json()).error.code).toBe("conflict");
    expect((await getProfile())?.xp).toBe(25);
  });

  it("400 se a missão não está completa", async () => {
    expect((await post("quality_session")).status).toBe(400);
  });

  it("404 se o código não existe", async () => {
    expect((await post("nope")).status).toBe(404);
  });

  it("401 sem cookie e 403 sem Origin ou com Origin de outro site", async () => {
    expect((await post("study_30", { auth: false })).status).toBe(401);
    expect((await post("study_30", { origin: null })).status).toBe(403);
    expect((await post("study_30", { origin: "https://evil.com" })).status).toBe(403);
    expect(await prisma.questClaim.count()).toBe(0);
  });
});
