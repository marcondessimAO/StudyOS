import { prisma } from "@/lib/db";
import { handle, json, noContent, parseId, parseJson, requireAuth, requireSameOrigin } from "@/lib/http";
import { deleteSession, updateSession } from "@/lib/services/session-history";
import { sessionPatchSchema } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Context): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    const id = parseId((await params).id);
    const patch = await parseJson(req, sessionPatchSchema);
    return json(await updateSession(prisma, id, patch));
  });
}

export async function DELETE(req: Request, { params }: Context): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    await deleteSession(prisma, parseId((await params).id));
    return noContent();
  });
}
