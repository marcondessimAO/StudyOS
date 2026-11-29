import { prisma } from "@/lib/db";
import { handle, json, requireAuth } from "@/lib/http";
import { getStats } from "@/lib/services/stats";

export const dynamic = "force-dynamic";

/** Tudo que o dashboard mostra (docs/04-api.md, Main.dc.html). */
export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    return json(await getStats(prisma));
  });
}
