/** Regras de acesso do middleware (puras, para testar sem servidor). */

export type AccessDecision = "allow" | "redirect" | "unauthorized";

const PUBLIC_PATHS = new Set(["/login", "/api/login", "/api/health"]);

export function decideAccess(pathname: string, authenticated: boolean, isDev: boolean): AccessDecision {
  if (authenticated || PUBLIC_PATHS.has(pathname)) return "allow";
  if (isDev && (pathname === "/dev" || pathname.startsWith("/dev/"))) return "allow";
  if (pathname === "/api" || pathname.startsWith("/api/")) return "unauthorized";
  return "redirect";
}

/** Só aceita caminhos internos ("/..."), evitando redirecionamento aberto depois do login. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  return value;
}
