import { beforeAll, describe, expect, it } from "vitest";
import { apiRequest } from "@/test/request";
import { makeSession, makeSubject } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { GET } from "./route";

beforeAll(async () => {
  await resetDatabase();
  const s = await makeSubject({ weeklyGoal: 300 });
  await makeSession(s.id, { minutes: 30, endedAt: new Date(Date.now() - 60_000) });
});

describe("GET /api/stats", () => {
  it("200 com todos os blocos do dashboard", async () => {
    const res = await GET(await apiRequest("/api/stats"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Object.keys(data).sort()).toEqual(
      [
        "day",
        "profile",
        "today",
        "week",
        "month",
        "avgRating",
        "bestHours",
        "heatmapRange",
        "heatmap",
        "bySubject",
        "recentSessions",
        "achievements",
      ].sort(),
    );
    expect(data.recentSessions).toHaveLength(1);
    expect(data.achievements).toHaveLength(10);
    expect(data.week.goalMinutes).toBe(300);
  });

  it("401 sem cookie", async () => {
    expect((await GET(await apiRequest("/api/stats", { auth: false }))).status).toBe(401);
  });
});
