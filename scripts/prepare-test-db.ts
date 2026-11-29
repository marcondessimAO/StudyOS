/**
 * Prepara o banco dos testes de integração: cria o banco se não existir e aplica as migrações.
 * Uso: `npm run test:int` (roda isto antes do vitest). Nunca toca no banco de desenvolvimento.
 */
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { assertTestDatabase, loadDotEnv, testDatabaseUrl } from "../src/test/test-db";

async function main(): Promise<void> {
  loadDotEnv();
  const url = testDatabaseUrl();
  const name = assertTestDatabase(url);

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
  try {
    const rows = await admin.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = ${name}) AS "exists"`;
    if (!rows[0]?.exists) {
      // O nome foi validado por assertTestDatabase (só [a-z0-9_]), então pode ir no SQL.
      await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
      console.log(`test-db: banco ${name} criado.`);
    }
  } finally {
    await admin.$disconnect();
  }

  execSync("npx prisma migrate deploy", {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, DATABASE_URL: url },
  });
  console.log(`test-db: ${name} pronto (migrações aplicadas).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
