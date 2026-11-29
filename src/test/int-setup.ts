/**
 * Setup dos testes de integração: garante que o Prisma aponta para o banco *_test e limpa as
 * tabelas antes de cada arquivo. Testes que precisam de estado limpo entre casos chamam
 * resetDatabase() (src/test/reset.ts).
 */
import { afterAll, beforeAll } from "vitest";
import { prisma } from "@/lib/db";
import { resetDatabase } from "./reset";
import { assertTestDatabase } from "./test-db";

assertTestDatabase(process.env.DATABASE_URL ?? "");

beforeAll(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});
