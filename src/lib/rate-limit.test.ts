import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("permite 5 tentativas por minuto e bloqueia a 6ª com Retry-After", () => {
    const limiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) expect(limiter.check("1.2.3.4", t0 + i * 1000).allowed).toBe(true);
    const blocked = limiter.check("1.2.3.4", t0 + 5000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(55);
  });

  it("a janela desliza: depois de 1 minuto da primeira tentativa libera de novo", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.check("ip", 0).allowed).toBe(true);
    expect(limiter.check("ip", 30_000).allowed).toBe(true);
    expect(limiter.check("ip", 59_999).allowed).toBe(false);
    expect(limiter.check("ip", 60_000).allowed).toBe(true);
  });

  it("tentativas bloqueadas não estendem o bloqueio", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("ip", 0).allowed).toBe(true);
    for (let t = 1000; t < 60_000; t += 1000) expect(limiter.check("ip", t).allowed).toBe(false);
    expect(limiter.check("ip", 60_000).allowed).toBe(true);
  });

  it("IPs diferentes têm contadores separados", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("b", 0).allowed).toBe(true);
    expect(limiter.check("a", 1).allowed).toBe(false);
  });

  it("descarta chaves antigas para não crescer sem limite", () => {
    const limiter = createRateLimiter({ limit: 5, windowMs: 1000 });
    for (let i = 0; i < 50; i++) limiter.check(`ip-${i}`, 0);
    expect(limiter.size()).toBe(50);
    limiter.check("novo", 5000);
    expect(limiter.size()).toBe(1);
  });

  it("usa o relógio atual por padrão", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("ip").allowed).toBe(true);
    expect(limiter.check("ip").allowed).toBe(false);
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost/api/login", { headers });

  it("usa o primeiro valor de x-forwarded-for", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.2" }))).toBe("203.0.113.7");
    expect(clientIp(req({ "x-forwarded-for": "  198.51.100.1  " }))).toBe("198.51.100.1");
  });

  it("sem o header (ou vazio) cai para 'local'", () => {
    expect(clientIp(req({}))).toBe("local");
    expect(clientIp(req({ "x-forwarded-for": " , 10.0.0.1" }))).toBe("local");
  });
});
