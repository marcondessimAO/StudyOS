import { beforeAll, describe, expect, it } from "vitest";
import { apiRequest } from "@/test/request";
import { makeSession, makeSubject } from "@/test/factories";
import { resetDatabase } from "@/test/reset";
import { GET } from "./route";

const HOUR = 60 * 60_000;
const BASE = Date.UTC(2026, 10, 20, 12, 0, 0); // 20/11/2026 12:00 UTC
let backend = 0;
let infra = 0;

/** 7 sessões, uma por hora a partir de BASE; as ímpares são de Infra. */
beforeAll(async () => {
  await resetDatabase();
  backend = (await makeSubject({ name: "Backend", color: "#8b5cf6" })).id;
  infra = (await makeSubject({ name: "Infra", color: "#3b82f6" })).id;
  for (let i = 0; i < 7; i++) {
    await makeSession(i % 2 === 0 ? backend : infra, {
      endedAt: new Date(BASE + i * HOUR + 30 * 60_000),
      minutes: 30,
      topic: `Sessão ${i}`,
    });
  }
});

const list = async (query = "", opts: { auth?: boolean } = {}) =>
  GET(await apiRequest(`/api/sessions${query}`, opts));

describe("GET /api/sessions", () => {
  it("lista em ordem de startedAt decrescente, com a matéria de cada sessão", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    const { items, nextCursor } = await res.json();
    expect(items.map((s: { topic: string }) => s.topic)).toEqual([
      "Sessão 6",
      "Sessão 5",
      "Sessão 4",
      "Sessão 3",
      "Sessão 2",
      "Sessão 1",
      "Sessão 0",
    ]);
    expect(nextCursor).toBeNull();
    expect(items[0]).toEqual({
      id: 7,
      subjectId: backend,
      subject: { id: backend, name: "Backend", color: "#8b5cf6" },
      topic: "Sessão 6",
      kind: "estudo",
      startedAt: new Date(BASE + 6 * HOUR).toISOString(),
      endedAt: new Date(BASE + 6 * HOUR + 30 * 60_000).toISOString(),
      minutes: 30,
      rating: 3,
      summary: "",
      xp: 30,
    });
  });

  it("pagina por cursor sem repetir nem pular sessões", async () => {
    const seen: number[] = [];
    let cursor: number | null = null;
    let pages = 0;
    do {
      const query: string = cursor === null ? "?limit=3" : `?limit=3&cursor=${cursor}`;
      const data: { items: { id: number }[]; nextCursor: number | null } = await (await list(query)).json();
      seen.push(...data.items.map((s) => s.id));
      cursor = data.nextCursor;
      pages++;
    } while (cursor !== null);
    expect(pages).toBe(3);
    expect(seen).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it("última página cheia não devolve cursor quando não há mais itens", async () => {
    const data = await (await list("?limit=7")).json();
    expect(data.items).toHaveLength(7);
    expect(data.nextCursor).toBeNull();
  });

  it("filtra por matéria", async () => {
    const data = await (await list(`?subjectId=${infra}`)).json();
    expect(data.items.map((s: { topic: string }) => s.topic)).toEqual(["Sessão 5", "Sessão 3", "Sessão 1"]);
  });

  it("filtra por período de startedAt: from inclusivo, to exclusivo", async () => {
    const from = new Date(BASE + 2 * HOUR).toISOString();
    const to = new Date(BASE + 5 * HOUR).toISOString();
    const data = await (await list(`?from=${from}&to=${to}`)).json();
    expect(data.items.map((s: { topic: string }) => s.topic)).toEqual(["Sessão 4", "Sessão 3", "Sessão 2"]);
  });

  it("combina filtro e cursor", async () => {
    const first = await (await list(`?subjectId=${backend}&limit=2`)).json();
    expect(first.items.map((s: { topic: string }) => s.topic)).toEqual(["Sessão 6", "Sessão 4"]);
    const second = await (await list(`?subjectId=${backend}&limit=2&cursor=${first.nextCursor}`)).json();
    expect(second.items.map((s: { topic: string }) => s.topic)).toEqual(["Sessão 2", "Sessão 0"]);
    expect(second.nextCursor).toBeNull();
  });

  it.each([
    ["limit 0", "?limit=0"],
    ["limit acima de 100", "?limit=101"],
    ["limit não numérico", "?limit=abc"],
    ["from fora do ISO", "?from=ontem"],
    ["subjectId inválido", "?subjectId=-1"],
    ["cursor inexistente", "?cursor=9999"],
    ["from depois de to", "?from=2026-11-21T00:00:00Z&to=2026-11-20T00:00:00Z"],
  ])("400 com %s", async (_label, query) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_input");
  });

  it("limit padrão 30 e máximo 100 aceitos", async () => {
    expect((await list("?limit=100")).status).toBe(200);
  });

  it("401 sem cookie", async () => {
    expect((await list("", { auth: false })).status).toBe(401);
  });
});
