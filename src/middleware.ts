import { NextResponse, type NextRequest } from "next/server";
import { decideAccess } from "./lib/access";
import { isAuthenticated } from "./lib/auth";

/**
 * Protege páginas e /api/* (docs/08-seguranca.md). Livres: /login, /api/login, /api/health,
 * assets e /dev/* só em desenvolvimento. Os handlers da API checam o cookie de novo.
 */
export async function middleware(req: NextRequest): Promise<NextResponse> {
  const { pathname, search } = req.nextUrl;
  const authenticated = await isAuthenticated(req.headers.get("cookie"));
  const decision = decideAccess(pathname, authenticated, process.env.NODE_ENV !== "production");

  if (decision === "allow") return NextResponse.next();
  if (decision === "unauthorized") {
    return NextResponse.json({ error: { code: "unauthorized", message: "Faça login." } }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Tudo, menos arquivos internos do Next e estáticos com extensão.
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|txt|xml|woff2?)$).*)",
  ],
};
