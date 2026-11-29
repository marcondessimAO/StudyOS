import { prisma } from "@/lib/db";
import { handle, json, requireAuth } from "@/lib/http";
import { getQuests } from "@/lib/services/quests";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    return json(await getQuests(prisma));
  });
}
