/**
 * Banco dos testes de integração (`npm run test:int`). Fica no mesmo Postgres de desenvolvimento,
 * num banco separado cujo nome TEM de terminar em "_test" (os testes apagam todas as tabelas).
 */

export const DEFAULT_TEST_DATABASE_URL = "postgresql://studyos:studyos@localhost:5432/studyos_test";

/** Carrega o .env (se existir) sem dependências: Node 20.12+ tem process.loadEnvFile. */
export function loadDotEnv(): void {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Sem .env (ex.: CI): as variáveis vêm do ambiente.
  }
}

export function testDatabaseUrl(): string {
  return process.env.DATABASE_URL_TEST || DEFAULT_TEST_DATABASE_URL;
}

/** Nome do banco da URL, garantindo que é um banco de teste com nome seguro. */
export function assertTestDatabase(url: string): string {
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(`DATABASE_URL_TEST precisa apontar para um banco "*_test" (recebido: "${name}").`);
  }
  return name;
}

/** Tabelas do schema, na ordem segura para TRUNCATE ... CASCADE. */
export const TABLES = ["StudySession", "Subject", "Achievement", "QuestClaim", "Profile"] as const;
