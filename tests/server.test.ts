import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { __resetRateLimit } from "@/lib/shared/rateLimit";
import server, { app, byPrecedence, routePath } from "@/server";

// Every request here stays inside the process: routes either need no upstream
// or fail validation before reaching one.
const get = (path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers: { "x-real-ip": "203.0.113.7", ...headers } });

describe("server", () => {
  test("health answers without touching the rate limiter", async () => {
    const response = await get("/api/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("RateLimit-Limit")).toBeNull();
  });

  test("unknown routes are a JSON 404", async () => {
    const response = await get("/api/v1/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not Found" });
  });

  test("bad params are a 400 from the handler's own validation", async () => {
    expect((await get("/api/v1/anime/ongoing/abc")).status).toBe(400);
    expect((await get("/api/v1/comic/bad%20slug!")).status).toBe(400);
  });

  test("API responses carry CORS and security headers", async () => {
    const response = await get("/api");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  test("preflight is answered without a handler", async () => {
    const response = await app.request("/api/v1/anime/home", { method: "OPTIONS" });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET,OPTIONS");
  });

  test("legacy paths reach the v1 handler", async () => {
    // Same validation error as the v1 path proves it was routed there.
    const response = await get("/api/ongoing-anime/abc");
    expect(response.status).toBe(400);
  });

  test("docs and the root redirect", async () => {
    const docs = await app.request("/docs");
    expect(docs.status).toBe(200);
    expect(await docs.text()).toContain("/vendor/scalar-standalone.js");
    expect((await app.request("/")).headers.get("location")).toBe("/docs");
  });

  test("rate limits per client, except for the internal token", async () => {
    __resetRateLimit();
    process.env.INTERNAL_API_TOKEN = "test-token";
    const client = { "x-real-ip": "198.51.100.9" };

    let status = 200;
    for (let i = 0; i < 2000 && status !== 429; i++) status = (await get("/api", client)).status;
    expect(status).toBe(429);

    const internal = await get("/api", { ...client, "x-internal-token": "test-token" });
    expect(internal.status).toBe(200);
    delete process.env.INTERNAL_API_TOKEN;
  });
});

describe("with INTERNAL_API_TOKEN set", () => {
  beforeEach(() => {
    __resetRateLimit();
    process.env.INTERNAL_API_TOKEN = "test-token";
  });
  afterEach(() => {
    delete process.env.INTERNAL_API_TOKEN;
  });

  test("data needs the token, on current and legacy paths", async () => {
    for (const path of ["/api/v1/anime/ongoing/abc", "/api/ongoing-anime/abc", "/api/openapi.json"]) {
      expect((await get(path)).status).toBe(401);
      expect((await get(path, { "x-internal-token": "wrong" })).status).toBe(401);
      expect((await get(path, { "x-internal-token": "test-token" })).status).not.toBe(401);
    }
  });

  test("monitoring and browser playback stay public", async () => {
    expect((await get("/api")).status).toBe(200);
    expect((await get("/api/health")).status).toBe(200);
    for (const path of ["/api/v1/tv/channels/bad%20id!/stream", "/api/v1/radio/stations/bad%20id!/stream"]) {
      expect((await get(path)).status).toBe(400);
    }
  });

  test("docs are hidden", async () => {
    for (const path of ["/", "/docs", "/vendor/scalar-standalone.js"]) {
      expect((await get(path)).status).toBe(404);
    }
  });
});

describe("stream proxy rate limit", () => {
  test("a live player's polling does not hit the general 120/min budget", async () => {
    __resetRateLimit();
    const client = { "x-real-ip": "198.51.100.77" };
    // An invalid id fails validation without touching the network; the rate
    // limiter still counts it, which is all this checks.
    let limited = 0;
    for (let i = 0; i < 300; i++) {
      if ((await get("/api/v1/tv/channels/bad%20id!/stream", client)).status === 429) limited++;
    }
    expect(limited).toBe(0);
    // The general bucket for the same client is untouched by stream traffic.
    expect((await get("/api", client)).status).toBe(200);
  });
});

describe("Bun.serve options", () => {
  // Bun's default 10s idle timeout cut off slow upstream fetches mid-request.
  test("slow upstream requests are not cut off by Bun's 10s default", () => {
    expect(server.idleTimeout).toBeGreaterThanOrEqual(120);
  });
});

describe("route table", () => {
  test("maps file paths to Hono paths", () => {
    expect(routePath("api/v1/comic/[slug]/chapter/[chapter]/route.ts")).toBe(
      "/api/v1/comic/:slug/chapter/:chapter",
    );
    expect(routePath("api/route.ts")).toBe("/api");
  });

  test("literal segments win over parameters in the same position", () => {
    const sorted = ["/api/v1/comic/:slug", "/api/v1/comic/browse", "/api/v1/movie/:id", "/api/v1/movie/genres"].sort(
      byPrecedence,
    );
    expect(sorted.indexOf("/api/v1/comic/browse")).toBeLessThan(sorted.indexOf("/api/v1/comic/:slug"));
    expect(sorted.indexOf("/api/v1/movie/genres")).toBeLessThan(sorted.indexOf("/api/v1/movie/:id"));
  });
});
