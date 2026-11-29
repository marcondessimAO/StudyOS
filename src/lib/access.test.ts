import { describe, expect, it } from "vitest";
import { decideAccess, safeNext } from "./access";

describe("decideAccess", () => {
  it.each(["/login", "/api/login", "/api/health"])("%s é livre mesmo sem login", (path) => {
    expect(decideAccess(path, false, false)).toBe("allow");
  });

  it("/dev/* é livre só em desenvolvimento", () => {
    expect(decideAccess("/dev/tokens", false, true)).toBe("allow");
    expect(decideAccess("/dev/tokens", false, false)).toBe("redirect");
  });

  it("páginas sem login redirecionam para /login", () => {
    expect(decideAccess("/", false, false)).toBe("redirect");
    expect(decideAccess("/sessoes", false, true)).toBe("redirect");
    expect(decideAccess("/login-falso", false, false)).toBe("redirect");
  });

  it("/api/* sem login devolve 401 (inclusive logout e rotas parecidas com as livres)", () => {
    expect(decideAccess("/api/subjects", false, false)).toBe("unauthorized");
    expect(decideAccess("/api/logout", false, false)).toBe("unauthorized");
    expect(decideAccess("/api/healthz", false, false)).toBe("unauthorized");
    expect(decideAccess("/api/login/extra", false, false)).toBe("unauthorized");
    expect(decideAccess("/api", false, false)).toBe("unauthorized");
  });

  it("com login tudo passa", () => {
    expect(decideAccess("/", true, false)).toBe("allow");
    expect(decideAccess("/api/subjects", true, false)).toBe("allow");
  });
});

describe("safeNext", () => {
  it("aceita só caminhos internos", () => {
    expect(safeNext("/sessoes?x=1")).toBe("/sessoes?x=1");
    expect(safeNext("/")).toBe("/");
  });

  it.each([
    null,
    undefined,
    "",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "javascript:alert(1)",
    "sessoes",
  ])("recusa %j e volta para /", (value) => {
    expect(safeNext(value)).toBe("/");
  });
});
