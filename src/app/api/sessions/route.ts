import { prisma } from "@/lib/db";
import { handle, json, parseJson, parseQuery, requireAuth, requireSameOrigin } from "@/lib/http";
import { listSessions } from "@/lib/services/session-history";
import { finishSession } from "@/lib/services/sessions";
import { sessionCreateSchema, sessionsQuerySchema } from "@/lib/validation";

/** Histórico paginado por cursor (docs/04-api.md). */
export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    return json(await listSessions(prisma, parseQuery(req, sessionsQuerySchema)));
  });
}

/** Finalizar sessão (docs/04-api.md): devolve a sessão gravada e o reward para a tela de recompensa. */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    const input = await parseJson(req, sessionCreateSchema);
    return json(await finishSession(prisma, input), 201);
  });
}
