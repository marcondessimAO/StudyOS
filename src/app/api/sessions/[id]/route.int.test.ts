import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { apiRequest, routeParams } from "@/test/request";
import { getProfile, makeSession, makeSubject, setProfile } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { DELETE, PATCH } from "./route";

const DAY = 24 * 60 * 60_000;
let subjectId = 0;

beforeEach(async () => {
  await resetDatabase();
  subjectId = (await makeSubject({ name: "Backend" })).id;
});

type Opts = { auth?: boolean; origin?: string | null };
const patch = async (id: string | number, body: unknown, opts: Opts = {}) =>
  PATCH(
    await apiRequest(`/api/sessions/${id}`, { method: "PATCH", body, ...opts }),
    routeParams({ id: String(id) }),
  );
const remove = async (id: string | number, opts: Opts = {}) =>
  DELETE(
    await apiRequest(`/api/sessions/${id}`, { method: "DELETE", ...opts }),
    routeParams({ id: String(id) }),
  );

describe("PATCH /api/sessions/:id", () => {
  it("mudar a nota recalcula o XP base, mantém os bônus gravados e recalcula o perfil", async () => {
    // 60 min, nota 4, primeira do dia: base 72 + 20 = 92.
    const s = await makeSession(subjectId, { minutes: 60, rating: 4, xp: 92, bonusXp: 20 });
    await setProfile({ xp: 92, streak: 1, bestStreak: 1 });

    const res = await patch(s.id, { rating: 2 });

    expect(res.status).toBe(200);
    // Nova base: round(60 × 0.8) = 48, mais os 20 de bônus mantidos.
    expect(await res.json()).toMatchObject({ id: s.id, rating: 2, xp: 68, minutes: 60 });
    expect(await prisma.studySession.findUniqueOrThrow({ where: { id: s.id } })).toMatchObject({
      xp: 68,
      bonusXp: 20,
    });
    expect((await getProfile())?.xp).toBe(68);
  });

  it("o lucky_double já concedido também é mantido (valor fixo gravado)", async () => {
    // 30 min nota 3 com lucky_double: 30 + 30 = 60, bonusXp 30. Nota 5 → base 42 + 30.
    const s = await makeSession(subjectId, { minutes: 30, rating: 3, xp: 60, bonusXp: 30 });
    const res = await patch(s.id, { rating: 5 });
    expect((await res.json()).xp).toBe(72);
  });

  it("editar tópico, tipo e resumo não muda o XP", async () => {
    const s = await makeSession(subjectId, { minutes: 30, rating: 3, xp: 50, bonusXp: 20 });
    const res = await patch(s.id, { topic: " Novo tópico ", kind: "revisao", summary: "Resumo" });
    expect(await res.json()).toMatchObject({
      topic: "Novo tópico",
      kind: "revisao",
      summary: "Resumo",
      xp: 50,
    });
  });

  it("move a sessão para outra matéria", async () => {
    const other = await makeSubject({ name: "Infra", color: "#3b82f6" });
    const s = await makeSession(subjectId);
    const res = await patch(s.id, { subjectId: other.id });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      subjectId: other.id,
      subject: { id: other.id, name: "Infra", color: "#3b82f6" },
    });
  });

  it("404 se a sessão não existe ou se a nova matéria não existe", async () => {
    expect((await patch(999, { rating: 3 })).status).toBe(404);
    const s = await makeSession(subjectId);
    const res = await patch(s.id, { subjectId: 999 });
    expect(res.status).toBe(404);
    expect((await prisma.studySession.findUniqueOrThrow({ where: { id: s.id } })).subjectId).toBe(subjectId);
  });

  it.each([
    ["corpo vazio", {}],
    ["nota 6", { rating: 6 }],
    ["tipo desconhecido", { kind: "aula" }],
    ["tópico longo", { topic: "x".repeat(121) }],
    ["resumo longo", { summary: "x".repeat(501) }],
  ])("400 com %s", async (_label, body) => {
    const s = await makeSession(subjectId);
    expect((await patch(s.id, body)).status).toBe(400);
  });

  it("400 com id inválido", async () => {
    expect((await patch("abc", { rating: 3 })).status).toBe(400);
  });

  it("401 sem cookie e 403 com Origin errado", async () => {
    const s = await makeSession(subjectId, { rating: 3 });
    expect((await patch(s.id, { rating: 5 }, { auth: false })).status).toBe(401);
    expect((await patch(s.id, { rating: 5 }, { origin: "https://evil.com" })).status).toBe(403);
    expect((await prisma.studySession.findUniqueOrThrow({ where: { id: s.id } })).rating).toBe(3);
  });
});

describe("DELETE /api/sessions/:id", () => {
  it("204 e recalcula o perfil (streak e XP)", async () => {
    const now = Date.now();
    await makeSession(subjectId, { endedAt: new Date(now - 2 * DAY), minutes: 30, xp: 50 });
    const middle = await makeSession(subjectId, { endedAt: new Date(now - DAY), minutes: 30, xp: 50 });
    await makeSession(subjectId, { endedAt: new Date(now - 60_000), minutes: 30, xp: 50 });
    await setProfile({ xp: 150, streak: 3, bestStreak: 3 });

    const res = await remove(middle.id);

    expect(res.status).toBe(204);
    expect(await prisma.studySession.count()).toBe(2);
    expect(await getProfile()).toMatchObject({ xp: 100, streak: 1, bestStreak: 1 });
  });

  it("XP de missão já coletada permanece (doc 05)", async () => {
    const s = await makeSession(subjectId, { minutes: 30, xp: 50 });
    await prisma.questClaim.create({ data: { day: "2026-11-29", code: "study_30", xp: 25 } });
    await remove(s.id);
    expect((await getProfile())?.xp).toBe(25);
  });

  it("404 se não existe, 400 com id inválido", async () => {
    expect((await remove(999)).status).toBe(404);
    expect((await remove("0")).status).toBe(400);
  });

  it("401 sem cookie e 403 sem Origin", async () => {
    const s = await makeSession(subjectId);
    expect((await remove(s.id, { auth: false })).status).toBe(401);
    expect((await remove(s.id, { origin: null })).status).toBe(403);
    expect(await prisma.studySession.count()).toBe(1);
  });
});
