/**
 * Helpers para testar handlers de rota chamando GET/POST... diretamente com objetos Request.
 * Os valores de senha e segredo são fictícios e só existem nos testes (vitest*.config.ts).
 */
import { AUTH_COOKIE, createSessionToken } from "@/lib/auth";

export const TEST_ORIGIN = "http://localhost:3000";
export const TEST_PASSWORD = "senha-de-teste";
export const TEST_SECRET = "segredo-de-teste-0123456789abcdef";

export async function authCookie(): Promise<string> {
  return `${AUTH_COOKIE}=${await createSessionToken(process.env.AUTH_SECRET ?? TEST_SECRET)}`;
}

export interface ApiRequestOptions {
  method?: string;
  /** Objeto serializado como JSON; string vai como está. */
  body?: unknown;
  /** Inclui o cookie de sessão (padrão true). */
  auth?: boolean;
  /** Header Origin; null para omitir. Padrão: TEST_ORIGIN. */
  origin?: string | null;
  headers?: Record<string, string>;
}

export async function apiRequest(path: string, options: ApiRequestOptions = {}): Promise<Request> {
  const { method = "GET", body, auth = true, origin = TEST_ORIGIN, headers = {} } = options;
  const finalHeaders: Record<string, string> = { host: "localhost:3000", ...headers };
  if (origin !== null) finalHeaders.origin = origin;
  if (auth) finalHeaders.cookie = await authCookie();
  let payload: string | undefined;
  if (body !== undefined) {
    payload = typeof body === "string" ? body : JSON.stringify(body);
    finalHeaders["content-type"] ??= "application/json";
  }
  return new Request(`${TEST_ORIGIN}${path}`, { method, headers: finalHeaders, body: payload });
}

/** Contexto de rota dinâmica do Next 15 (params é uma Promise). */
export function routeParams<T extends Record<string, string>>(params: T): { params: Promise<T> } {
  return { params: Promise.resolve(params) };
}
