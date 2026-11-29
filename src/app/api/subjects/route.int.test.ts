import { beforeEach, describe, expect, it } from "vitest";
import { apiRequest } from "@/test/request";
import { makeSubject } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { GET, POST } from "./route";

beforeEach(async () => {
  await resetDatabase();
});

describe("GET /api/subjects", () => {
  it("lista as matérias no formato do doc 04 (ordem de criação)", async () => {
    await makeSubject({ name: "Backend", color: "#8b5cf6", weeklyGoal: 360 });
    await makeSubject({ name: "Infra", color: "#3b82f6", weeklyGoal: 180 });
    const res = await GET(await apiRequest("/api/subjects"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { id: 1, name: "Backend", color: "#8b5cf6", weeklyGoal: 360 },
      { id: 2, name: "Infra", color: "#3b82f6", weeklyGoal: 180 },
    ]);
  });

  it("401 sem cookie", async () => {
    expect((await GET(await apiRequest("/api/subjects", { auth: false }))).status).toBe(401);
  });
});

describe("POST /api/subjects", () => {
  const create = async (body: unknown, opts: { auth?: boolean; origin?: string | null } = {}) =>
    POST(await apiRequest("/api/subjects", { method: "POST", body, ...opts }));

  it("201 com a matéria criada", async () => {
    const res = await create({ name: "Backend", color: "#8b5cf6", weeklyGoal: 360 });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 1, name: "Backend", color: "#8b5cf6", weeklyGoal: 360 });
  });

  it("aplica os padrões do banco quando cor e meta não vêm, e apara espaços do nome", async () => {
    const res = await create({ name: "  Segurança  " });
    expect(await res.json()).toMatchObject({ name: "Segurança", color: "#8b5cf6", weeklyGoal: 0 });
  });

  it.each([
    ["nome vazio", { name: "   " }],
    ["nome com 61 caracteres", { name: "x".repeat(61) }],
    ["cor fora de #RRGGBB", { name: "A", color: "violeta" }],
    ["cor curta", { name: "A", color: "#fff" }],
    ["meta negativa", { name: "A", weeklyGoal: -1 }],
    ["meta acima de 10080", { name: "A", weeklyGoal: 10081 }],
    ["meta fracionária", { name: "A", weeklyGoal: 1.5 }],
  ])("400 com %s", async (_label, body) => {
    const res = await create(body);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_input");
  });

  it("aceita nome com 60 caracteres e meta 10080", async () => {
    expect((await create({ name: "x".repeat(60), weeklyGoal: 10080 })).status).toBe(201);
  });

  it("409 com nome repetido", async () => {
    await create({ name: "Backend" });
    const res = await create({ name: "Backend" });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("conflict");
  });

  it("401 sem cookie e 403 sem Origin ou com Origin de outro site", async () => {
    expect((await create({ name: "A" }, { auth: false })).status).toBe(401);
    expect((await create({ name: "A" }, { origin: null })).status).toBe(403);
    expect((await create({ name: "A" }, { origin: "https://evil.com" })).status).toBe(403);
  });
});
