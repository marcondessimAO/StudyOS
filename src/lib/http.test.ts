import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AUTH_COOKIE, createSessionToken } from "./auth";
import {
  ApiError,
  apiError,
  handle,
  json,
  noContent,
  parseJson,
  parseQuery,
  parseId,
  requireAuth,
  requireSameOrigin,
} from "./http";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const post = (body: string | undefined, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/x", { method: "POST", body, headers });

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("esperava ApiError");
}

describe("respostas", () => {
  it("json, noContent e apiError no formato { error: { code, message } }", async () => {
    const ok = json({ a: 1 }, 201);
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({ a: 1 });
    expect(noContent().status).toBe(204);
    const err = apiError("not_found", "Não existe", 404);
    expect(err.status).toBe(404);
    expect(await err.json()).toEqual({ error: { code: "not_found", message: "Não existe" } });
  });
});

describe("handle", () => {
  it("converte ApiError em resposta de erro", async () => {
    const res = await handle(async () => {
      throw new ApiError(409, "conflict", "Já existe");
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "conflict", message: "Já existe" } });
  });

  it("erro inesperado vira 500 sem vazar detalhes (e é logado)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handle(async () => {
      throw new Error("senha do banco: xyz");
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "server_error", message: "Erro interno." } });
    expect(log).toHaveBeenCalled();
  });

  it("devolve a resposta do handler quando não há erro", async () => {
    const res = await handle(async () => json({ ok: true }));
    expect(res.status).toBe(200);
  });
});

describe("parseJson", () => {
  const schema = z.object({ name: z.string().min(1) });

  it("valida e remove campos desconhecidos", async () => {
    const data = await parseJson(
      post(JSON.stringify({ name: "x", extra: 1 }), { "content-type": "application/json" }),
      schema,
    );
    expect(data).toEqual({ name: "x" });
  });

  it("aceita charset no Content-Type", async () => {
    const req = post(JSON.stringify({ name: "x" }), { "content-type": "application/json; charset=utf-8" });
    expect(await parseJson(req, schema)).toEqual({ name: "x" });
  });

  it("400 sem Content-Type JSON", async () => {
    const err = await errorOf(parseJson(post("name=x", { "content-type": "text/plain" }), schema));
    expect(err).toMatchObject({ status: 400, code: "invalid_input" });
  });

  it("400 com JSON quebrado", async () => {
    const err = await errorOf(parseJson(post("{", { "content-type": "application/json" }), schema));
    expect(err).toMatchObject({ status: 400, code: "invalid_input" });
  });

  it("400 com o campo inválido na mensagem", async () => {
    const err = await errorOf(parseJson(post("{}", { "content-type": "application/json" }), schema));
    expect(err.status).toBe(400);
    expect(err.message).toContain("name");
  });
});

describe("parseQuery e parseId", () => {
  it("valida a query string", () => {
    const schema = z.object({ limit: z.coerce.number().int().max(100).default(30) });
    expect(parseQuery(new Request("http://x/api?limit=10"), schema)).toEqual({ limit: 10 });
    expect(parseQuery(new Request("http://x/api"), schema)).toEqual({ limit: 30 });
    expect(() => parseQuery(new Request("http://x/api?limit=500"), schema)).toThrow(ApiError);
  });

  it("parseId aceita inteiros positivos e recusa o resto com 400", () => {
    expect(parseId("42")).toBe(42);
    for (const bad of ["0", "-1", "1.5", "abc", ""]) {
      expect(() => parseId(bad)).toThrow(ApiError);
    }
  });
});

describe("requireSameOrigin", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost:3000/api/x", { method: "POST", headers });

  it("aceita Origin com o mesmo host do Host", () => {
    expect(() =>
      requireSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" })),
    ).not.toThrow();
  });

  it("sem header Host usa o host da URL", () => {
    expect(() => requireSameOrigin(req({ origin: "http://localhost:3000" }))).not.toThrow();
  });

  it("aceita https://DOMAIN quando DOMAIN está definido", () => {
    vi.stubEnv("DOMAIN", "study.exemplo.com");
    expect(() =>
      requireSameOrigin(req({ origin: "https://study.exemplo.com", host: "app:3000" })),
    ).not.toThrow();
    expect(() => requireSameOrigin(req({ origin: "http://study.exemplo.com", host: "app:3000" }))).toThrow(
      ApiError,
    );
  });

  it.each([
    ["sem Origin", {}],
    ["Origin de outro site", { origin: "https://evil.com", host: "localhost:3000" }],
    ["Origin com outra porta", { origin: "http://localhost:4000", host: "localhost:3000" }],
    ["Origin 'null'", { origin: "null", host: "localhost:3000" }],
  ])("403 com %s", (_label, headers) => {
    try {
      requireSameOrigin(req(headers));
      throw new Error("deveria falhar");
    } catch (error) {
      expect(error).toMatchObject({ status: 403, code: "forbidden" });
    }
  });
});

describe("requireAuth", () => {
  it("aceita cookie válido", async () => {
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste-0123456789abcdef");
    const token = await createSessionToken("segredo-de-teste-0123456789abcdef");
    const req = new Request("http://x/api", { headers: { cookie: `${AUTH_COOKIE}=${token}` } });
    await expect(requireAuth(req)).resolves.toBeUndefined();
  });

  it("401 sem cookie, com cookie inválido ou sem AUTH_SECRET", async () => {
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste-0123456789abcdef");
    expect(await errorOf(requireAuth(new Request("http://x/api")))).toMatchObject({ status: 401 });
    const bad = new Request("http://x/api", { headers: { cookie: `${AUTH_COOKIE}=1.abc` } });
    expect(await errorOf(requireAuth(bad))).toMatchObject({ status: 401, code: "unauthorized" });
    vi.stubEnv("AUTH_SECRET", "");
    const token = await createSessionToken("segredo-de-teste-0123456789abcdef");
    const noSecret = new Request("http://x/api", { headers: { cookie: `${AUTH_COOKIE}=${token}` } });
    expect(await errorOf(requireAuth(noSecret))).toMatchObject({ status: 401 });
  });
});
