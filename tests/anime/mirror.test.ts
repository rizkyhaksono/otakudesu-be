import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import mirror, { __resetNonce } from "@/utils/anime/mirror";

const realFetch = globalThis.fetch;
const realBase = process.env.ANIME_BASE_URL;

// IP literals keep the SSRF guard off the network (no DNS lookup).
const OLD = "http://8.8.8.8";
const NEW = "http://1.1.1.1";
const EMBED = "http://9.9.9.9/embed/abc";
const token = Buffer.from(JSON.stringify({ id: 1, i: 0, q: "480p" })).toString("base64");

/** Old domain 301s everything to the new one, whose AJAX endpoint only accepts POST. */
function upstream(url: string, init: RequestInit = {}): Response {
  const method = init.method ?? "GET";
  if (url.startsWith(OLD)) {
    const location = url.replace(OLD, NEW);
    if (init.redirect === "manual") return new Response(null, { status: 301, headers: { location } });
    // What a followed fetch does per spec: a POST that hits a 301 continues as a GET.
    return upstream(location, { ...init, method: "GET", body: undefined });
  }
  if (url === `${NEW}/wp-admin/admin-ajax.php`) {
    if (method !== "POST") return new Response("0", { status: 400 });
    const isMirror = new URLSearchParams(String(init.body)).has("nonce");
    const data = isMirror ? Buffer.from(`<iframe src="${EMBED}"></iframe>`).toString("base64") : "nonce";
    return Response.json({ data });
  }
  if (url === EMBED) return new Response("<html></html>");
  return new Response("missing", { status: 404 });
}

beforeEach(() => {
  __resetNonce();
  process.env.ANIME_BASE_URL = OLD;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    upstream(String(input), init)) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realBase === undefined) delete process.env.ANIME_BASE_URL;
  else process.env.ANIME_BASE_URL = realBase;
});

describe("mirror", () => {
  test("still resolves after the upstream moves to a new domain", async () => {
    expect(await mirror(token)).toEqual({ url: EMBED, embeddable: true, video: null });
  });
});
