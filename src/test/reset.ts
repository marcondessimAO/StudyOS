import { prisma } from "@/lib/db";
import { TABLES, assertTestDatabase } from "./test-db";

/** Apaga todos os dados do banco de teste e reinicia os ids. Recusa qualquer banco que não seja *_test. */
export async function resetDatabase(): Promise<void> {
  assertTestDatabase(process.env.DATABASE_URL ?? "");
  const list = TABLES.map((t) => `"${t}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}
