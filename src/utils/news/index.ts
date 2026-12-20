import { fetchHtml } from "@/lib/shared/http";
import { getNewsFeedUrl } from "@/lib/shared/env";
import { parseFeed } from "@/lib/news/rss";
import { parseArticle } from "@/lib/news/article";
import { matchNews } from "@/lib/news/match";
import { assertPublicUrl } from "@/lib/shared/ssrf";
import { NotFoundError } from "@/lib/shared/errors";
import type { NewsArticle, NewsItem } from "@/types/news";

const SOURCE = { name: "Anime News Network", url: "https://www.animenewsnetwork.com/" };

const INDEX_TTL_MS = 30 * 60 * 1000;

let cached: { at: number; value: Promise<NewsItem[]> } | null = null;

// The RSS feed only carries the latest ~60 items; everything we have seen is
// kept here so older pages stay browsable.
// shortcut: per-process memory, resets on deploy/restart; move to Redis/disk if history must survive.
const ARCHIVE_MAX = 1000;
const archive = new Map<string, NewsItem>();

const byNewest = (a: NewsItem, b: NewsItem) =>
  (Date.parse(b.published_at ?? "") || 0) - (Date.parse(a.published_at ?? "") || 0);

function remember(items: NewsItem[]): NewsItem[] {
  for (const item of items) archive.set(item.id, item);
  const sorted = [...archive.values()].sort(byNewest);
  for (const old of sorted.slice(ARCHIVE_MAX)) archive.delete(old.id);
  return sorted.slice(0, ARCHIVE_MAX);
}

/**
 * The feed doubles as the id -> URL index for article pages.
 *
 * An article is only reachable through a link we published, so resolving the id
 * against this list means the fetcher never takes a URL from the caller — the
 * same rule the stream proxies follow.
 */
function getIndex(): Promise<NewsItem[]> {
  const now = Date.now();
  if (cached && now - cached.at < INDEX_TTL_MS) return cached.value;

  const value = fetchHtml(getNewsFeedUrl(), {
    revalidate: 1800,
    headers: { Accept: "application/rss+xml, application/xml, text/xml" },
  })
    .then((xml) => remember(parseFeed(xml)))
    .catch((error) => {
      cached = null;
      throw error;
    });

  cached = { at: now, value };
  return value;
}

export const news = async (options: { q?: string; limit?: number } = {}): Promise<NewsItem[]> => {
  const items = await getIndex();
  if (options.q) return matchNews(options.q, items, options.limit ?? 6);
  return options.limit ? items.slice(0, options.limit) : items;
};

export type NewsPage = {
  items: NewsItem[];
  page: number;
  per_page: number;
  total: number;
  has_next: boolean;
};

/** Newest first, `perPage` (default 20) per page. */
export const newsPage = async (page = 1, perPage = 20): Promise<NewsPage> => {
  const items = await getIndex();
  const start = (page - 1) * perPage;
  return {
    items: items.slice(start, start + perPage),
    page,
    per_page: perPage,
    total: items.length,
    has_next: start + perPage < items.length,
  };
};

export const newsArticle = async (id: string): Promise<NewsArticle> => {
  const items = await getIndex();
  const item = items.find((entry) => entry.id === id);
  if (!item) throw new NotFoundError("Article not found");

  const target = await assertPublicUrl(item.link);
  const html = await fetchHtml(target.toString(), { revalidate: 86_400, publicOnly: true });

  return { ...item, ...parseArticle(html), source: SOURCE };
};

/** Test seam. */
export function __resetNews() {
  cached = null;
  archive.clear();
}
