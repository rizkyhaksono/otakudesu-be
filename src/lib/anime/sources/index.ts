import type { AnimeSource, SourceMirror } from "./types";
import { anoboy } from "./anoboy";
import { oploverz } from "./oploverz";

/**
 * Non-otakudesu sites queried for extra servers. Order is the order servers
 * are listed in; a site that is down or has no match just contributes none.
 */
export const SOURCES: AnimeSource[] = [oploverz, anoboy];

const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; mirrors: SourceMirror[] }>();

/**
 * Ask every source in parallel; each gets at most `budgetMs` so one slow site
 * cannot hold the rest. Video servers come first (they play in our own
 * player), duplicates by URL are dropped.
 */
export async function findAllSources(
  title: string,
  episode: number,
  budgetMs = 12_000,
): Promise<SourceMirror[]> {
  const key = `${title.toLowerCase()}#${episode}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.mirrors;

  const results = await Promise.allSettled(
    SOURCES.map((source) =>
      Promise.race([
        source.findEpisode(title, episode),
        new Promise<SourceMirror[]>((resolve) => setTimeout(() => resolve([]), budgetMs).unref?.()),
      ]),
    ),
  );

  const seen = new Set<string>();
  const mirrors = results
    .flatMap((result) => (result.status === "fulfilled" ? result.value : []))
    .filter((mirror) => {
      const id = mirror.video?.url ?? mirror.embed;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((a, b) => Number(!!b.video) - Number(!!a.video));

  // Cache empty results too, but briefly: a site may just have been down.
  cache.set(key, { at: mirrors.length ? Date.now() : Date.now() - TTL_MS + 5 * 60 * 1000, mirrors });
  return mirrors;
}

/** Test seam. */
export function __resetSourceCache() {
  cache.clear();
}
