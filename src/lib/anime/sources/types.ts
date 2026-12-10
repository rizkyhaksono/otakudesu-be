import type { DirectVideo } from "@/lib/anime/directVideo";

/**
 * One playable server for an episode from a non-otakudesu site.
 * At least one of `video` (played in our own player) or `embed` (an iframe
 * URL that allows embedding on other sites) is set.
 */
export type SourceMirror = {
  /** "360p" | "480p" | "720p" | "1080p" | "auto" */
  quality: string;
  video: DirectVideo | null;
  embed: string | null;
};

export type AnimeSource = {
  /** Internal id, never shown in the UI. */
  id: string;
  /**
   * Find `episode` of the series titled `title` (otakudesu's title, e.g.
   * "Koori no Jouheki Season 2") and return its playable servers. Return []
   * when not found or not confidently matched; never throw for "not found".
   */
  findEpisode(title: string, episode: number): Promise<SourceMirror[]>;
};

/** Jaccard overlap of title tokens, 0..1. "Season 2" vs "2nd Season" etc. normalised. */
export function titleScore(a: string, b: string): number {
  // Season numbers must count ("Frieren" is not "Frieren Season 2"), so
  // single digits are kept; a bare season 1 marker is dropped.
  const norm = (t: string) =>
    new Set(
      t
        .toLowerCase()
        .replace(/sub(title)?\s*indo(nesia)?/g, " ")
        .replace(/\b(\d+)(st|nd|rd|th)\s+season\b/g, "season $1")
        .replace(/\bs(\d+)\b/g, "season $1")
        .replace(/\bseason\s+1\b/g, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .split(" ")
        .filter((w) => w && !["the", "no", "wa", "ga", "season", "episode", "eps"].includes(w)),
    );
  const season = (t: string) =>
    Number(/(?:season|s)\s*(\d+)|(\d+)(?:st|nd|rd|th)\s+season/i.exec(t)?.slice(1).find(Boolean) ?? 1);
  if (season(a) !== season(b)) return 0;
  const x = norm(a);
  const y = norm(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const word of x) if (y.has(word)) shared++;
  return shared / (x.size + y.size - shared);
}

/** Minimum titleScore to accept a match; below this, return no mirrors. */
export const MATCH_THRESHOLD = 0.6;
