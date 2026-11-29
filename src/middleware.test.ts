import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_COOKIE, createSessionToken } from "./lib/auth";
import { middleware } from "./middleware";

const SECRET = "segredo-de-teste-0123456789abcdef";

async function run(path: string, cookie?: string) {
  vi.stubEnv("AUTH_SECRET", SECRET);
  const headers: Record<string, string> = cookie ? { cookie: `${AUTH_COOKIE}=${cookie}` } : {};
  return middleware(new NextRequest(`http://localhost:3000${path}`, { headers }));
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("middleware", () => {
  it("página sem cookie redireciona para /login?next=<rota>", async () => {
    const res = await run("/sessoes?subjectId=2");
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/sessoes?subjectId=2");
  });

  it("/api/* sem cookie devolve 401 no formato de erro da API", async () => {
    const res = await run("/api/subjects");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Faça login." } });
  });

  it("cookie inválido ou expirado é tratado como ausente", async () => {
    expect((await run("/api/subjects", "1.abc")).status).toBe(401);
    const expired = await createSessionToken(SECRET, Date.UTC(2020, 0, 1));
    expect((await run("/", expired)).status).toBe(307);
  });

  it("cookie válido deixa passar", async () => {
    const token = await createSessionToken(SECRET);
    const res = await run("/api/subjects", token);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it.each(["/login", "/api/login", "/api/health"])("%s é livre", async (path) => {
    const res = await run(path);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("sem AUTH_SECRET configurado ninguém entra", async () => {
    const token = await createSessionToken(SECRET);
    vi.stubEnv("AUTH_SECRET", "");
    const res = await middleware(
      new NextRequest("http://localhost:3000/api/subjects", {
        headers: { cookie: `${AUTH_COOKIE}=${token}` },
      }),
    );
    expect(res.status).toBe(401);
  });
});
