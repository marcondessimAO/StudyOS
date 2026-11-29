import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/health (banco real)", () => {
  it("200 { ok: true } sem precisar de login", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
