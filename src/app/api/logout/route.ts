import { clearSessionCookie } from "@/lib/auth";
import { handle, noContent, requireAuth, requireSameOrigin } from "@/lib/http";

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    return noContent({ "Set-Cookie": clearSessionCookie() });
  });
}
