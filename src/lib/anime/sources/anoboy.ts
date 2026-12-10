import { load } from "cheerio";
import { inspectMirror } from "@/lib/anime/directVideo";
import { fetchHtml } from "@/lib/shared/http";
import { MATCH_THRESHOLD, titleScore, type AnimeSource, type SourceMirror } from "./types";

const FETCH = { revalidate: 3600, timeoutMs: 6000 };
const DEADLINE_MS = 10_000;
const MAX_SERVERS = 8;

/** Search results as `{ title, url }`. Pure. */
export function parseSearch(html: string): { title: string; url: string }[] {
  const $ = load(html);
  return $(".absearch-grid a.abch-series")
    .map((_, a) => ({
      title: ($(a).attr("title") || $(a).find("h3").text()).trim(),
      url: $(a).attr("href") ?? "",
    }))
    .get()
    .filter((r) => r.title && r.url);
}

/** URL of episode `n` on a series page, or null. Pure. */
export function parseEpisodeLink(html: string, n: number): string | null {
  const $ = load(html);
  for (const a of $("a.abch-episode").toArray()) {
    const label = $(a).attr("title") || $(a).text();
    const num = /\bepisode\s+(\d+)\b/i.exec(label)?.[1];
    if (num && Number(num) === n) return $(a).attr("href") ?? null;
  }
  return null;
}

/** Decoded iframe URLs from `<select class="mirror">`, deduped. Pure. */
export function parseServers(html: string): { quality: string; url: string }[] {
  const $ = load(html);
  const seen = new Set<string>();
  const servers: { quality: string; url: string }[] = [];
  $("select.mirror option").each((_, option) => {
    const value = $(option).attr("value");
    if (!value) return;
    const iframe = Buffer.from(value, "base64").toString("utf8");
    const src = /<iframe[^>]+src=["']([^"']+)["']/i.exec(iframe)?.[1]?.replaceAll("&amp;", "&");
    if (!src || !/^https?:\/\//i.test(src) || seen.has(src)) return;
    seen.add(src);
    const quality = /(\d{3,4})p/i.exec($(option).text())?.[1];
    servers.push({ quality: quality ? `${quality}p` : "auto", url: src });
  });
  return servers;
}

/** Only follow links back into anoboy itself; scraped hrefs are untrusted. */
function sameOrigin(url: string, base: string): boolean {
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

async function find(base: string, title: string, episode: number): Promise<SourceMirror[]> {
  const results = parseSearch(await fetchHtml(`${base}/?s=${encodeURIComponent(title)}`, FETCH));
  const best = results
    .map((r) => ({ ...r, score: titleScore(title, r.title) }))
    .filter((r) => r.score >= MATCH_THRESHOLD && sameOrigin(r.url, base))
    .sort((a, b) => b.score - a.score)[0];
  if (!best) return [];

  const episodeUrl = parseEpisodeLink(await fetchHtml(best.url, FETCH), episode);
  if (!episodeUrl || !sameOrigin(episodeUrl, base)) return [];

  const servers = parseServers(await fetchHtml(episodeUrl, FETCH)).slice(0, MAX_SERVERS);
  const inspected = await Promise.allSettled(servers.map((s) => inspectMirror(s.url)));
  return servers.flatMap((server, i): SourceMirror[] => {
    const result = inspected[i];
    if (result?.status !== "fulfilled") return [];
    const { video, embeddable } = result.value;
    if (video) return [{ quality: server.quality, video, embed: null }];
    if (embeddable) return [{ quality: server.quality, video: null, embed: server.url }];
    return [];
  });
}

export const anoboy: AnimeSource = {
  id: "anoboy",
  async findEpisode(title, episode) {
    const base = (process.env.ANIME_SOURCE_ANOBOY_URL ?? "https://anoboy.be").replace(/\/+$/, "");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<SourceMirror[]>((resolve) => {
      timer = setTimeout(() => resolve([]), DEADLINE_MS);
    });
    try {
      return await Promise.race([find(base, title, episode).catch(() => []), deadline]);
    } finally {
      clearTimeout(timer);
    }
  },
};
