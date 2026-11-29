import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { assertTestDatabase, loadDotEnv, testDatabaseUrl } from "./src/test/test-db";

/**
 * Testes de integração (*.int.test.ts): rotas e serviços contra um Postgres real.
 * Rode com `npm run test:int`, que antes prepara o banco (scripts/prepare-test-db.ts).
 */
loadDotEnv();
const databaseUrl = testDatabaseUrl();
assertTestDatabase(databaseUrl);

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.int.test.ts"],
    setupFiles: ["src/test/int-setup.ts"],
    // Todos os arquivos usam o mesmo banco: um de cada vez.
    fileParallelism: false,
    passWithNoTests: true,
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Valores fictícios, só para os testes. DATABASE_URL aponta para o banco *_test.
    env: {
      DATABASE_URL: databaseUrl,
      APP_TZ: "America/Sao_Paulo",
      APP_PASSWORD: "senha-de-teste",
      AUTH_SECRET: "segredo-de-teste-0123456789abcdef",
      DOMAIN: "",
    },
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/app/api/**/*.ts"],
      exclude: ["**/*.test.ts"],
      reporter: ["text"],
      reportsDirectory: "coverage-int",
    },
  },
});
