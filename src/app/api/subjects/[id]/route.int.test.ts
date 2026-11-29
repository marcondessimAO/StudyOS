import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { apiRequest, routeParams } from "@/test/request";
import { getProfile, makeSession, makeSubject, setProfile } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { DELETE, PATCH } from "./route";

beforeEach(async () => {
  await resetDatabase();
});

const patch = async (
  id: string | number,
  body: unknown,
  opts: { auth?: boolean; origin?: string | null } = {},
) =>
  PATCH(
    await apiRequest(`/api/subjects/${id}`, { method: "PATCH", body, ...opts }),
    routeParams({ id: String(id) }),
  );

const remove = async (id: string | number, opts: { auth?: boolean; origin?: string | null } = {}) =>
  DELETE(
    await apiRequest(`/api/subjects/${id}`, { method: "DELETE", ...opts }),
    routeParams({ id: String(id) }),
  );

describe("PATCH /api/subjects/:id", () => {
  it("atualiza só os campos enviados", async () => {
    const s = await makeSubject({ name: "Backend", color: "#8b5cf6", weeklyGoal: 360 });
    const res = await patch(s.id, { weeklyGoal: 420 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: s.id, name: "Backend", color: "#8b5cf6", weeklyGoal: 420 });
  });

  it("400 com corpo vazio, campo inválido ou id inválido", async () => {
    const s = await makeSubject();
    expect((await patch(s.id, {})).status).toBe(400);
    expect((await patch(s.id, { color: "azul" })).status).toBe(400);
    expect((await patch("abc", { name: "X" })).status).toBe(400);
    expect((await patch(0, { name: "X" })).status).toBe(400);
  });

  it("404 se a matéria não existe", async () => {
    const res = await patch(999, { name: "X" });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });

  it("409 ao renomear para um nome que já existe", async () => {
    await makeSubject({ name: "Backend" });
    const other = await makeSubject({ name: "Infra" });
    expect((await patch(other.id, { name: "Backend" })).status).toBe(409);
  });

  it("401 sem cookie e 403 com Origin errado", async () => {
    const s = await makeSubject();
    expect((await patch(s.id, { name: "X" }, { auth: false })).status).toBe(401);
    expect((await patch(s.id, { name: "X" }, { origin: "https://evil.com" })).status).toBe(403);
  });
});

describe("DELETE /api/subjects/:id", () => {
  it("204, exclui as sessões em cascata e recalcula o perfil", async () => {
    const keep = await makeSubject({ name: "Fica" });
    const drop = await makeSubject({ name: "Sai" });
    const yesterday = new Date(Date.now() - 24 * 60 * 60_000);
    await makeSession(keep.id, { endedAt: yesterday, minutes: 30, xp: 50 });
    await makeSession(drop.id, { minutes: 60, xp: 92 });
    await makeSession(drop.id, { minutes: 20, xp: 20 });
    await setProfile({ xp: 162, streak: 2, bestStreak: 2 });

    const res = await remove(drop.id);

    expect(res.status).toBe(204);
    expect(await prisma.subject.count()).toBe(1);
    expect(await prisma.studySession.count()).toBe(1);
    const profile = await getProfile();
    expect(profile).toMatchObject({ xp: 50, streak: 1, bestStreak: 1 });
  });

  it("XP de missões coletadas permanece depois de excluir a matéria", async () => {
    const s = await makeSubject();
    await makeSession(s.id, { minutes: 40, xp: 60 });
    await prisma.questClaim.create({ data: { day: "2026-11-29", code: "study_30", xp: 25 } });
    await remove(s.id);
    expect((await getProfile())?.xp).toBe(25);
  });

  it("404 se a matéria não existe", async () => {
    expect((await remove(999)).status).toBe(404);
  });

  it("401 sem cookie e 403 sem Origin", async () => {
    const s = await makeSubject();
    expect((await remove(s.id, { auth: false })).status).toBe(401);
    expect((await remove(s.id, { origin: null })).status).toBe(403);
    expect(await prisma.subject.count()).toBe(1);
  });
});
