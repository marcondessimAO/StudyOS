import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getProfile, makeSession, makeSubject, setProfile } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { claimQuest, getQuests } from "./quests";

const TZ = "America/Sao_Paulo";
// Domingo, 29/11/2026, 12:00 em São Paulo.
const NOW = new Date("2026-11-29T15:00:00.000Z");
const TODAY = "2026-11-29";
const sp = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);
const opts = { now: NOW, tz: TZ };
let subjectId = 0;

beforeEach(async () => {
  await resetDatabase();
  subjectId = (await makeSubject()).id;
});

describe("getQuests", () => {
  it("dia, próxima meia-noite local e os três status (in_progress, claimable, claimed)", async () => {
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 60, rating: 3, summary: "A" });
    await makeSession(subjectId, { endedAt: sp(TODAY, "10:00"), minutes: 35, rating: 3, summary: "B" });
    await makeSession(subjectId, { endedAt: sp("2026-11-28", "23:50"), minutes: 30, rating: 5 }); // ontem
    await prisma.questClaim.create({ data: { day: TODAY, code: "two_summaries", xp: 15 } });

    expect(await getQuests(prisma, opts)).toEqual({
      day: TODAY,
      resetsAt: "2026-11-30T03:00:00.000Z",
      items: [
        {
          code: "study_30",
          title: "Estudar 30 min hoje",
          xp: 25,
          progress: 95,
          target: 30,
          status: "claimable",
        },
        {
          code: "two_summaries",
          title: "Escrever 2 resumos",
          xp: 15,
          progress: 2,
          target: 2,
          status: "claimed",
        },
        {
          code: "quality_session",
          title: "Sessão de qualidade (25 min, nota 4+)",
          xp: 30,
          progress: 0,
          target: 1,
          status: "in_progress",
        },
      ],
    });
  });

  it("coletas de outros dias não contam", async () => {
    await prisma.questClaim.create({ data: { day: "2026-11-28", code: "study_30", xp: 25 } });
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 30 });
    const { items } = await getQuests(prisma, opts);
    expect(items[0].status).toBe("claimable");
  });
});

describe("claimQuest", () => {
  it("grava a coleta, soma o XP ao perfil e devolve o antes/depois (com level up)", async () => {
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 30, xp: 50 });
    await setProfile({ xp: 990, streak: 1, bestStreak: 1, lastStudyDay: TODAY });

    const result = await claimQuest(prisma, "study_30", opts);

    expect(result).toEqual({
      xpGained: 25,
      xpBefore: 990,
      xpTotal: 1015,
      levelBefore: 4,
      level: 5,
      levelUp: true,
    });
    expect((await getProfile())?.xp).toBe(1015);
    expect(await prisma.questClaim.findMany({ select: { day: true, code: true, xp: true } })).toEqual([
      { day: TODAY, code: "study_30", xp: 25 },
    ]);
  });

  it("sem perfil ainda: cria com o XP da missão", async () => {
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 30, rating: 4 });
    const result = await claimQuest(prisma, "quality_session", opts);
    expect(result).toMatchObject({ xpBefore: 0, xpTotal: 30, levelUp: false });
  });

  it("coletar duas vezes → 409 e o XP entra uma única vez", async () => {
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 30 });
    await setProfile({ xp: 100 });
    await claimQuest(prisma, "study_30", opts);
    await expect(claimQuest(prisma, "study_30", opts)).rejects.toMatchObject({
      status: 409,
      code: "conflict",
    });
    expect((await getProfile())?.xp).toBe(125);
    expect(await prisma.questClaim.count()).toBe(1);
  });

  it("duas coletas simultâneas: a unicidade (day, code) do banco garante uma só", async () => {
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 30 });
    await setProfile({ xp: 100 });
    const results = await Promise.allSettled([
      claimQuest(prisma, "study_30", opts),
      claimQuest(prisma, "study_30", opts),
      claimQuest(prisma, "study_30", opts),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(2);
    for (const f of failed) expect(f.reason).toMatchObject({ status: 409 });
    expect((await getProfile())?.xp).toBe(125);
    expect(await prisma.questClaim.count()).toBe(1);
  });

  it("missão incompleta → 400", async () => {
    await makeSession(subjectId, { endedAt: sp(TODAY, "09:00"), minutes: 29 });
    await expect(claimQuest(prisma, "study_30", opts)).rejects.toMatchObject({ status: 400 });
    expect(await prisma.questClaim.count()).toBe(0);
  });

  it("sessões de ontem não completam missão de hoje → 400", async () => {
    await makeSession(subjectId, { endedAt: sp("2026-11-28", "20:00"), minutes: 60 });
    await expect(claimQuest(prisma, "study_30", opts)).rejects.toMatchObject({ status: 400 });
  });

  it("código inexistente → 404", async () => {
    await expect(claimQuest(prisma, "nope", opts)).rejects.toMatchObject({ status: 404, code: "not_found" });
  });
});
