import { prisma } from "@/lib/db";
import { handle, json, parseJson, requireAuth, requireSameOrigin } from "@/lib/http";
import { finishSession } from "@/lib/services/sessions";
import { sessionCreateSchema } from "@/lib/validation";

/** Finalizar sessão (docs/04-api.md): devolve a sessão gravada e o reward para a tela de recompensa. */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    const input = await parseJson(req, sessionCreateSchema);
    return json(await finishSession(prisma, input), 201);
  });
}
