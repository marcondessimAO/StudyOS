import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Testes unitários: não precisam de banco. Os de integração (*.int.test.ts) rodam com
 * `npm run test:int` (vitest.int.config.ts).
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "prisma/**/*.test.ts"],
    exclude: ["**/node_modules/**", "src/**/*.int.test.ts"],
    passWithNoTests: true,
    // Valores fictícios, só para os testes (nunca usados fora deles).
    env: {
      APP_TZ: "America/Sao_Paulo",
      APP_PASSWORD: "senha-de-teste",
      AUTH_SECRET: "segredo-de-teste-0123456789abcdef",
      DOMAIN: "",
    },
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts"],
      // db.ts só cria o PrismaClient; services/ fala com o banco e é coberto por `npm run test:int`.
      exclude: ["src/lib/**/*.test.ts", "src/lib/db.ts", "src/lib/services/**"],
      reporter: ["text", "html"],
    },
  },
});
