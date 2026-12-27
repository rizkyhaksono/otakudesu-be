import { safeFetch } from "@/lib/shared/ssrf";

export type DirectVideo = { url: string; type: "mp4" | "hls" };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const VIDEO_URL = /https?:\/\/[^\s"'<>\\]+?\.(mp4|m3u8)(?:\?[^\s"'<>\\]*)?(?=["'\s<>\\]|$)/gi;

/**
 * Pull a directly playable file out of a mirror page (desustream wraps a plain
 * MP4 in its own player). Pure: no network.
 *
 * Rejected: googlevideo links (`ip=` locks them to the server that fetched the
 * page) and archive.org links with a doubled `/download/https://` path (404).
 */
export function extractVideo(html: string): DirectVideo | null {
  for (const match of html.replaceAll("&amp;", "&").matchAll(VIDEO_URL)) {
    const url = match[0];
    if (/googlevideo\.com/i.test(url) || /\/download\/https?:/i.test(url)) continue;
    return { url, type: match[1]!.toLowerCase() === "m3u8" ? "hls" : "mp4" };
  }
  return null;
}

/** Whether a frame-ancestors / X-Frame-Options pair lets us iframe the page. */
function embeddableFrom(headers: Headers): boolean {
  const xfo = headers.get("x-frame-options")?.toLowerCase() ?? "";
  if (xfo.includes("deny") || xfo.includes("sameorigin")) return false;

  const csp = headers.get("content-security-policy") ?? "";
  const directive = /frame-ancestors([^;]*)/i.exec(csp)?.[1]?.toLowerCase();
  if (!directive) return true;

  // Token-based, not substring: `*.otakudesu.blog` contains "*" but permits
  // nothing of ours, so only a bare `*` token counts as open.
  return directive.trim().split(/\s+/).includes("*");
}

/**
 * Hosts such as mp4upload answer 200 for a deleted file. Only the title is checked:
 * live players often carry "file not found" strings in their scripts.
 */
const REMOVED_TITLE = /<title>[^<]*\b(?:removed|deleted|not found)\b/i;

/**
 * Fetch a mirror page once: can it be iframed, and does it expose a direct
 * video we can play in our own player? Unknown (network error) means
 * "embeddable, no video" so the browser still gets to try the iframe.
 */
export async function inspectMirror(
  target: string,
): Promise<{ embeddable: boolean; video: DirectVideo | null }> {
  try {
    const response = await safeFetch(target, {
      headers: { "User-Agent": UA, Accept: "text/html,*/*" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const html = response.ok ? (await response.text()).slice(0, 512_000) : "";
    if (!response.ok) await response.body?.cancel();
    return {
      embeddable: embeddableFrom(response.headers) && !REMOVED_TITLE.test(html),
      video: extractVideo(html),
    };
  } catch {
    return { embeddable: true, video: null };
  }
}
