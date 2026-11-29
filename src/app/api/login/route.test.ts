import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_COOKIE, verifySessionToken } from "@/lib/auth";
import { TEST_ORIGIN, TEST_SECRET, TEST_PASSWORD, apiRequest, authCookie } from "@/test/request";
import { POST as login } from "./route";
import { POST as logout } from "../logout/route";

let ipCounter = 0;
/** Cada teste usa um IP diferente para não dividir o contador do rate limit. */
const loginRequest = (body: unknown, opts: { origin?: string | null; ip?: string } = {}) =>
  apiRequest("/api/login", {
    method: "POST",
    body,
    auth: false,
    origin: opts.origin,
    headers: { "x-forwarded-for": opts.ip ?? `10.0.0.${++ipCounter}` },
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/login", () => {
  it("204 com cookie de sessão válido quando a senha confere", async () => {
    const res = await login(await loginRequest({ password: TEST_PASSWORD }));
    expect(res.status).toBe(204);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(
      new RegExp(`^${AUTH_COOKIE}=\\d+\\.[A-Za-z0-9_-]+; HttpOnly; Secure; SameSite=Lax;`),
    );
    expect(setCookie).toContain("Max-Age=2592000");
    const token = setCookie.split(";")[0].split("=")[1];
    expect(await verifySessionToken(token, TEST_SECRET)).toBe(true);
  });

  it("401 com senha errada, sem cookie", async () => {
    const res = await login(await loginRequest({ password: "errada" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  it("400 com corpo inválido", async () => {
    expect((await login(await loginRequest({}))).status).toBe(400);
    expect((await login(await loginRequest({ password: "" }))).status).toBe(400);
    expect((await login(await loginRequest({ password: 123 }))).status).toBe(400);
  });

  it("403 sem Origin ou com Origin de outro site", async () => {
    expect((await login(await loginRequest({ password: TEST_PASSWORD }, { origin: null }))).status).toBe(403);
    const evil = await loginRequest({ password: TEST_PASSWORD }, { origin: "https://evil.com" });
    expect((await login(evil)).status).toBe(403);
  });

  it("429 na 6ª tentativa do mesmo IP em 1 minuto, mesmo com a senha certa", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await login(await loginRequest({ password: "errada" }, { ip: "203.0.113.50" }));
      expect(res.status).toBe(401);
    }
    const res = await login(await loginRequest({ password: TEST_PASSWORD }, { ip: "203.0.113.50" }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).error.code).toBe("rate_limited");
  });

  it("500 se APP_PASSWORD ou AUTH_SECRET não estiverem configurados (e loga o motivo)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("APP_PASSWORD", "");
    const res = await login(await loginRequest({ password: "" + TEST_PASSWORD }));
    expect(res.status).toBe(500);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("APP_PASSWORD"));
  });
});

describe("POST /api/logout", () => {
  it("204 e cookie expirado", async () => {
    const req = await apiRequest("/api/logout", { method: "POST" });
    const res = await logout(req);
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("401 sem cookie e 403 com Origin errado", async () => {
    expect((await logout(await apiRequest("/api/logout", { method: "POST", auth: false }))).status).toBe(401);
    const cookie = await authCookie();
    const req = new Request(`${TEST_ORIGIN}/api/logout`, {
      method: "POST",
      headers: { cookie, origin: "https://evil.com" },
    });
    expect((await logout(req)).status).toBe(403);
  });
});
