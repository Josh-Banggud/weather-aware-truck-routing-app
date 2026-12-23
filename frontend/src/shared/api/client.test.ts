import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch } from "./client";

function mockFetch(body: string, init: ResponseInit) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, init)));
}

afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("returns parsed JSON", async () => {
    mockFetch('{"status":"ok"}', { status: 200, headers: { "Content-Type": "application/json" } });
    await expect(apiFetch("/health/")).resolves.toEqual({ status: "ok" });
  });

  it("rejects a successful response that is not JSON (e.g. an HTML page)", async () => {
    mockFetch("<!doctype html><html></html>", { status: 200, headers: { "Content-Type": "text/html" } });
    await expect(apiFetch("/geocode/?q=Denver")).rejects.toMatchObject({ code: "bad_response" });
  });

  it("uses the API's error message on failure", async () => {
    mockFetch('{"detail":"Origin and destination are the same place.","code":"invalid"}', { status: 400 });
    const err = await apiFetch("/trips/plan/").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe("Origin and destination are the same place.");
  });
});
