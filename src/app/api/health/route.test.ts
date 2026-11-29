import { afterEach, describe, expect, it, vi } from "vitest";

const queryRaw = vi.fn();
vi.mock("@/lib/db", () => ({ prisma: { $queryRaw: queryRaw } }));

const { GET } = await import("./route");

afterEach(() => {
  queryRaw.mockReset();
  vi.restoreAllMocks();
});

describe("GET /api/health (sem banco)", () => {
  it("200 { ok: true } quando SELECT 1 responde", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("503 { ok: false } quando o banco não responde (e loga o erro)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    queryRaw.mockRejectedValue(new Error("connection refused"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
    expect(log).toHaveBeenCalled();
  });
});
