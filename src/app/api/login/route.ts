import { authConfig, createSessionToken, passwordMatches, sessionCookie } from "@/lib/auth";
import { apiError, handle, noContent, parseJson, requireSameOrigin } from "@/lib/http";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

// 5 tentativas por minuto por IP (docs/08-seguranca.md).
const limiter = createRateLimiter({ limit: 5, windowMs: 60_000 });

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    requireSameOrigin(req);
    const { allowed, retryAfterSeconds } = limiter.check(clientIp(req));
    if (!allowed) {
      return apiError("rate_limited", "Muitas tentativas. Tente de novo em instantes.", 429, {
        "Retry-After": String(retryAfterSeconds),
      });
    }

    const config = authConfig();
    if (!config) {
      console.error("[auth] APP_PASSWORD e AUTH_SECRET precisam estar definidos; login recusado.");
      return apiError("server_error", "Login não configurado no servidor.", 500);
    }

    const { password } = await parseJson(req, loginSchema);
    if (!(await passwordMatches(password, config.password, config.secret))) {
      return apiError("unauthorized", "Senha incorreta.", 401);
    }
    return noContent({ "Set-Cookie": sessionCookie(await createSessionToken(config.secret)) });
  });
}
