import { prisma } from "@/lib/db";
import { handle, json, noContent, parseId, parseJson, requireAuth, requireSameOrigin } from "@/lib/http";
import { deleteSubject, updateSubject } from "@/lib/services/subjects";
import { subjectPatchSchema } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Context): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    const id = parseId((await params).id);
    const patch = await parseJson(req, subjectPatchSchema);
    return json(await updateSubject(prisma, id, patch));
  });
}

export async function DELETE(req: Request, { params }: Context): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    await deleteSubject(prisma, parseId((await params).id));
    return noContent();
  });
}
