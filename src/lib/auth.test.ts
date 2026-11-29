import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTH_COOKIE,
  SESSION_TTL_SECONDS,
  authConfig,
  clearSessionCookie,
  createSessionToken,
  passwordMatches,
  readCookie,
  sessionCookie,
  verifySessionToken,
} from "./auth";

const SECRET = "segredo-de-teste-0123456789abcdef";
const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("token de sessão", () => {
  it("cria no formato <expiração>.<assinatura> e verifica", async () => {
    const token = await createSessionToken(SECRET, NOW);
    const [exp, sig] = token.split(".");
    expect(Number(exp)).toBe(NOW / 1000 + SESSION_TTL_SECONDS);
    expect(sig).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await verifySessionToken(token, SECRET, NOW)).toBe(true);
  });

  it("expira depois de 30 dias", async () => {
    const token = await createSessionToken(SECRET, NOW);
    const justBefore = NOW + SESSION_TTL_SECONDS * 1000 - 1;
    expect(await verifySessionToken(token, SECRET, justBefore)).toBe(true);
    expect(await verifySessionToken(token, SECRET, NOW + SESSION_TTL_SECONDS * 1000)).toBe(false);
  });

  it("recusa token assinado com outro segredo (trocar AUTH_SECRET invalida as sessões)", async () => {
    const token = await createSessionToken("outro-segredo-qualquer-123456789", NOW);
    expect(await verifySessionToken(token, SECRET, NOW)).toBe(false);
  });

  it("recusa expiração adulterada", async () => {
    const token = await createSessionToken(SECRET, NOW);
    const [exp, sig] = token.split(".");
    expect(await verifySessionToken(`${Number(exp) + 999999}.${sig}`, SECRET, NOW)).toBe(false);
  });

  it.each(["", "abc", "123", ".", "123.", ".abc", "x.y", "12.3.4", "1e9.abc", "-5.abc", "12.@@@"])(
    "recusa token malformado %j",
    async (token) => {
      expect(await verifySessionToken(token, SECRET, NOW)).toBe(false);
    },
  );

  it("recusa token sem segredo configurado", async () => {
    const token = await createSessionToken(SECRET, NOW);
    expect(await verifySessionToken(token, "", NOW)).toBe(false);
  });

  it("usa o relógio atual por padrão", async () => {
    const token = await createSessionToken(SECRET);
    expect(await verifySessionToken(token, SECRET)).toBe(true);
  });
});

describe("passwordMatches", () => {
  it("compara a senha certa e recusa as erradas (inclusive tamanhos diferentes)", async () => {
    expect(await passwordMatches("senha forte", "senha forte", SECRET)).toBe(true);
    expect(await passwordMatches("senha fortE", "senha forte", SECRET)).toBe(false);
    expect(await passwordMatches("senha", "senha forte", SECRET)).toBe(false);
    expect(await passwordMatches("", "senha forte", SECRET)).toBe(false);
  });

  it("nunca aceita senha configurada vazia", async () => {
    expect(await passwordMatches("", "", SECRET)).toBe(false);
  });
});

describe("cookies", () => {
  it("monta o Set-Cookie do doc 04 (HttpOnly, Secure, SameSite=Lax, 30 dias)", () => {
    expect(sessionCookie("123.abc")).toBe(
      `${AUTH_COOKIE}=123.abc; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`,
    );
    expect(clearSessionCookie()).toBe(`${AUTH_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
  });

  it("lê um cookie do header Cookie", () => {
    expect(readCookie("a=1; studyos_auth=123.abc; b=2", AUTH_COOKIE)).toBe("123.abc");
    expect(readCookie("studyos_auth=x=y", AUTH_COOKIE)).toBe("x=y");
    expect(readCookie("a=1", AUTH_COOKIE)).toBeNull();
    expect(readCookie(null, AUTH_COOKIE)).toBeNull();
  });
});

describe("authConfig", () => {
  it("devolve senha e segredo quando os dois existem", () => {
    vi.stubEnv("APP_PASSWORD", "p");
    vi.stubEnv("AUTH_SECRET", "s");
    expect(authConfig()).toEqual({ password: "p", secret: "s" });
  });

  it("devolve null se faltar qualquer um (login nunca aceita sem senha configurada)", () => {
    vi.stubEnv("APP_PASSWORD", "");
    vi.stubEnv("AUTH_SECRET", "s");
    expect(authConfig()).toBeNull();
    vi.stubEnv("APP_PASSWORD", "p");
    vi.stubEnv("AUTH_SECRET", undefined);
    expect(authConfig()).toBeNull();
  });
});
