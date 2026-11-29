import { prisma } from "@/lib/db";
import { handle, json, requireAuth, requireSameOrigin } from "@/lib/http";
import { claimQuest } from "@/lib/services/quests";

type Context = { params: Promise<{ code: string }> };

/** Coleta a missão do dia: 201, 409 (já coletada), 400 (incompleta) ou 404 (código inexistente). */
export async function POST(req: Request, { params }: Context): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    return json(await claimQuest(prisma, (await params).code), 201);
  });
}
