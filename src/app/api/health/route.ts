import { prisma } from "@/lib/db";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Sem autenticação (monitor externo): 200 se o banco responde a SELECT 1, senão 503. */
export async function GET(): Promise<Response> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return json({ ok: true });
  } catch (error) {
    console.error("[health] banco indisponível", error);
    return json({ ok: false }, 503);
  }
}
