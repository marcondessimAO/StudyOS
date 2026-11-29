/**
 * Rate limit em memória com janela deslizante (instância única, docs/08-seguranca.md).
 * Reiniciar o processo zera os contadores; aceitável para uso pessoal.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Segundos até a próxima tentativa ser aceita (0 quando allowed). */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string, nowMs?: number): RateLimitResult;
  /** Quantas chaves estão guardadas (para testes e diagnóstico). */
  size(): number;
}

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }): RateLimiter {
  const hits = new Map<string, number[]>();

  function prune(nowMs: number): void {
    for (const [key, times] of hits) {
      const recent = times.filter((t) => nowMs - t < windowMs);
      if (recent.length === 0) hits.delete(key);
      else hits.set(key, recent);
    }
  }

  return {
    check(key, nowMs = Date.now()) {
      prune(nowMs);
      const recent = hits.get(key) ?? [];
      if (recent.length >= limit) {
        const retryAfterMs = windowMs - (nowMs - recent[0]);
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
      }
      hits.set(key, [...recent, nowMs]);
      return { allowed: true, retryAfterSeconds: 0 };
    },
    size: () => hits.size,
  };
}

/** IP do cliente: primeiro valor de x-forwarded-for (o Caddy preenche), senão "local". */
export function clientIp(req: Request): string {
  const first = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || "local";
}
