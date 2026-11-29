/**
 * Helpers HTTP das rotas de API. Erros sempre no formato { error: { code, message } } (docs/04-api.md).
 */
import type { ZodType, ZodTypeDef } from "zod";
import { isAuthenticated } from "./auth";

export type ErrorCode =
  "invalid_input" | "unauthorized" | "forbidden" | "not_found" | "conflict" | "rate_limited" | "server_error";

/** Erro que vira resposta HTTP. Serviços lançam; handle() converte. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function json<T>(data: T, status = 200, headers?: HeadersInit): Response {
  return Response.json(data, { status, headers });
}

export function noContent(headers?: HeadersInit): Response {
  return new Response(null, { status: 204, headers });
}

export function apiError(code: ErrorCode, message: string, status: number, headers?: HeadersInit): Response {
  return Response.json({ error: { code, message } }, { status, headers });
}

/** Executa o handler convertendo ApiError em resposta e erros inesperados em 500 (sem vazar detalhes). */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) return apiError(error.code, error.message, error.status);
    console.error("[api] erro inesperado", error);
    return apiError("server_error", "Erro interno.", 500);
  }
}

function invalid(message: string): ApiError {
  return new ApiError(400, "invalid_input", message);
}

function describeIssues(issues: { path: (string | number)[]; message: string }[]): string {
  return issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
}

/** Lê o corpo JSON e valida com o schema. Campos desconhecidos são descartados. */
export async function parseJson<T>(req: Request, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw invalid("Content-Type deve ser application/json.");
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw invalid("JSON inválido.");
  }
  const result = schema.safeParse(body);
  if (!result.success) throw invalid(describeIssues(result.error.issues));
  return result.data;
}

/** Valida a query string da URL. */
export function parseQuery<T>(req: Request, schema: ZodType<T, ZodTypeDef, unknown>): T {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const result = schema.safeParse(params);
  if (!result.success) throw invalid(describeIssues(result.error.issues));
  return result.data;
}

/** Id numérico de rota dinâmica ([id]). */
export function parseId(raw: string): number {
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || !Number.isSafeInteger(Number(raw))) {
    throw invalid("id inválido.");
  }
  return Number(raw);
}

/** 401 se a requisição não tiver cookie de sessão válido (defesa em profundidade além do middleware). */
export async function requireAuth(req: Request): Promise<void> {
  if (!(await isAuthenticated(req.headers.get("cookie")))) {
    throw new ApiError(401, "unauthorized", "Faça login.");
  }
}

/**
 * Proteção contra CSRF para rotas que alteram dados (docs/08-seguranca.md): o Origin precisa ter o
 * mesmo host do Host da requisição, ou ser https://DOMAIN quando DOMAIN está definido. Sem Origin → 403.
 */
export function requireSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  const forbidden = new ApiError(403, "forbidden", "Origem da requisição não permitida.");
  if (!origin || origin === "null") throw forbidden;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw forbidden;
  }
  const host = req.headers.get("host") ?? new URL(req.url).host;
  if (originUrl.host === host) return;
  const domain = process.env.DOMAIN;
  if (domain && origin === `https://${domain}`) return;
  throw forbidden;
}
