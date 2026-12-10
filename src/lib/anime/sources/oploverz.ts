import { load } from "cheerio";
import { inspectMirror, type DirectVideo } from "@/lib/anime/directVideo";
import { fetchHtml, fetchJson } from "@/lib/shared/http";
import { MATCH_THRESHOLD, titleScore, type AnimeSource, type SourceMirror } from "./types";

/**
 * Oploverz is a SvelteKit site (domain rotates, see oploverz.mov). Search goes
 * to its public JSON backend (`/api/series?q=`, a case-insensitive substring
 * match on the title); that backend strips `streamUrl` from episodes, so the
 * servers are read from the SSR data inlined in the episode page.
 */
const FETCH = { revalidate: 3600, timeoutMs: 6000, retries: 0 } as const;
const MAX_SERVERS = 8;

type SearchResponse = { data?: { title?: string; slug?: string }[] };
export type OploverzServer = { label: string; url: string };

/** Pick the best-matching series slug from a `/api/series?q=` response. */
export function parseSearch(json: SearchResponse, title: string): string | null {
  let best: { slug: string; score: number } | null = null;
  for (const item of json.data ?? []) {
    if (!item.slug || !item.title) continue;
    const score = titleScore(title, item.title);
    if (score >= MATCH_THRESHOLD && (!best || score > best.score)) best = { slug: item.slug, score };
  }
  return best?.slug ?? null;
}

/**
 * Search terms, most specific first. The backend substring-matches, so the
 * season marker must go ("Season 2" vs their "S2"); titleScore re-checks it.
 */
export function searchQueries(title: string): string[] {
  const base = title
    .replace(/sub(title)?\s*indo(nesia)?/gi, " ")
    .replace(/\b(season\s*\d+|\d+(st|nd|rd|th)\s+season|s\d+|part\s*\d+)\b/gi, " ")
    .replace(/\s*(?::|\(|\s[-–]\s).*$/, "") // subtitles after a colon/dash rarely match their spelling
    .replace(/\s+/g, " ")
    .trim();
  const short = base.split(" ").slice(0, 2).join(" ");
  return [...new Set([base, short].filter((q) => q.length >= 3))];
}

/** Servers from an episode page: the inlined `streamUrl` list, else plain iframes. */
export function parseEpisode(html: string): OploverzServer[] {
  const $ = load(html);
  const servers: OploverzServer[] = [];
  const data = $("script")
    .toArray()
    .map((el) => $(el).text())
    .find((text) => text.includes("streamUrl:"));
  const list = data ? /streamUrl:\[(.*?)\]/s.exec(data)?.[1] : undefined;
  const str = String.raw`"((?:[^"\\]|\\.)*)"`;
  const entry = new RegExp(String.raw`\{source:${str},url:${str}\}`, "g");
  for (const m of list?.matchAll(entry) ?? []) {
    try {
      servers.push({ label: JSON.parse(`"${m[1]}"`), url: JSON.parse(`"${m[2]}"`) });
    } catch {
      // malformed escape: skip this server
    }
  }
  if (!servers.length) {
    $("iframe[src]").each((_, el) => {
      servers.push({ label: $(el).attr("title") ?? "", url: $(el).attr("src") ?? "" });
    });
  }
  return servers.filter((s) => /^https:\/\//i.test(s.url)).slice(0, MAX_SERVERS);
}

export function qualityOf(label: string): string {
  return /\b(360|480|720|1080)p?\b/i.exec(label)?.[1]?.concat("p") ?? "auto";
}

/** A direct file link on the page itself needs no inspection. */
export function directVideo(url: string): DirectVideo | null {
  const ext = /\.(mp4|m3u8)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase();
  return ext ? { url, type: ext === "m3u8" ? "hls" : "mp4" } : null;
}

async function toMirror(server: OploverzServer): Promise<SourceMirror | null> {
  const quality = qualityOf(server.label);
  const video = directVideo(server.url);
  if (video) return { quality, video, embed: null };
  const inspected = await inspectMirror(server.url);
  if (!inspected.video && !inspected.embeddable) return null;
  return { quality, video: inspected.video, embed: inspected.embeddable ? server.url : null };
}

async function findSlug(apiUrl: string, title: string): Promise<string | null> {
  for (const q of searchQueries(title)) {
    const json = await fetchJson<SearchResponse>(`${apiUrl}/api/series?q=${encodeURIComponent(q)}`, FETCH);
    const slug = parseSearch(json, title);
    if (slug) return slug;
  }
  return null;
}

async function find(title: string, episode: number): Promise<SourceMirror[]> {
  const baseUrl = (process.env.ANIME_SOURCE_OPLOVERZ_URL ?? "https://aku.oploverz.diy").replace(/\/+$/, "");
  const apiUrl = (process.env.ANIME_SOURCE_OPLOVERZ_API_URL ?? "https://backapi.oploverz.ac").replace(/\/+$/, "");
  const slug = await findSlug(apiUrl, title);
  if (!slug) return [];
  const html = await fetchHtml(`${baseUrl}/series/${encodeURIComponent(slug)}/episode/${episode}`, FETCH);
  const settled = await Promise.allSettled(parseEpisode(html).map(toMirror));
  return settled.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
}

export const oploverz: AnimeSource = {
  id: "oploverz",
  async findEpisode(title, episode) {
    // 2 searches + 1 page at 6s each could exceed the budget; inspectMirror has its own 10s cap.
    const deadline = new Promise<SourceMirror[]>((resolve) => setTimeout(resolve, 10_000, []));
    return Promise.race([find(title, episode).catch(() => []), deadline]);
  },
};
