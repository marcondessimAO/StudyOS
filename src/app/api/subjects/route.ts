import { prisma } from "@/lib/db";
import { handle, json, parseJson, requireAuth, requireSameOrigin } from "@/lib/http";
import { createSubject, listSubjects } from "@/lib/services/subjects";
import { subjectCreateSchema } from "@/lib/validation";

export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    return json(await listSubjects(prisma));
  });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    await requireAuth(req);
    requireSameOrigin(req);
    const input = await parseJson(req, subjectCreateSchema);
    return json(await createSubject(prisma, input), 201);
  });
}
