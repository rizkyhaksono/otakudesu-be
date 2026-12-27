import { num, text, url } from "@/lib/shared/sanitize";
import type {
  ComicChapter,
  ComicChapterRef,
  ComicDetail,
  ComicGenre,
  ComicHome,
  ComicSummary,
} from "@/types/comic";

/**
 * Pure mappers for Komiku (komiku.to). Upstream JSON in, API shape out — no
 * fetch, no env.
 *
 * Komiku is a SvelteKit site: every page has a `__data.json` twin holding the
 * data the page renders. Reading that instead of the HTML means a restyle does
 * not break us.
 */

type RawTerm = { name?: unknown; slug?: unknown };
type RawChapter = { number?: unknown; slug?: unknown; published_at?: unknown };
type RawComic = {
  slug?: unknown;
  title?: unknown;
  synopsis?: unknown;
  thumbnail?: { variants?: Record<string, unknown> } | null;
  type?: RawTerm | null;
  status?: RawTerm | null;
  genres?: RawTerm[];
  stats?: { views_total?: unknown } | null;
  latest_chapter?: RawChapter | null;
  first_chapter?: RawChapter | null;
};
type RawListing = {
  items?: RawComic[];
  total?: unknown;
  per_page?: unknown;
  filters?: { genres?: RawTerm[] };
};

/** The page data we read, across all page types. Every field may be missing. */
export type KomikuData = {
  home?: { blocks?: Record<string, { tabs?: { more?: unknown; items?: RawComic[] }[] }> };
  /** Catalogue pages. */
  listing?: RawListing;
  /** The search page. */
  result?: RawListing | null;
  comic?: RawComic;
  /** Only the newest 60; `chapterTotal` says how many exist. */
  chapters?: RawChapter[];
  chapterTotal?: number;
  pages?: { pages?: { src?: unknown }[] } | null;
};

export type KomikuPage = { data?: KomikuData; redirect?: string; status?: number };

/**
 * SvelteKit flattens page data into one array where every nested value is an
 * index into that array, and negative indexes stand for `undefined` and friends.
 */
function unflatten(values: unknown[]): unknown {
  const done = new Map<number, unknown>();
  const read = (index: unknown): unknown => {
    if (typeof index !== "number" || index < 0) return undefined;
    if (done.has(index)) return done.get(index);
    const value = values[index];
    if (Array.isArray(value)) {
      // `["Date", …]` and other tagged types: Komiku sends none that we read.
      if (typeof value[0] === "string") return undefined;
      const list: unknown[] = [];
      done.set(index, list);
      for (const item of value) list.push(read(item));
      return list;
    }
    if (value && typeof value === "object") {
      const object: Record<string, unknown> = {};
      done.set(index, object);
      for (const [key, item] of Object.entries(value)) {
        if (key !== "__proto__") object[key] = read(item);
      }
      return object;
    }
    return value;
  };
  return read(0);
}

/** Unwrap a `__data.json` body. Komiku answers HTTP 200 even for redirects and missing pages. */
export function parsePage(payload: unknown): KomikuPage {
  const body = payload as {
    type?: string;
    status?: number;
    location?: string;
    nodes?: ({ type?: string; data?: unknown[]; error?: { status?: number } } | null)[];
  } | null;
  if (body?.type === "redirect") return { status: body.status, redirect: body.location };

  // Layouts come first; the page itself is the last node.
  const node = body?.nodes?.filter(isPresent).at(-1);
  if (node?.type === "data" && Array.isArray(node.data)) {
    return { data: (unflatten(node.data) ?? {}) as KomikuData };
  }
  return { status: node?.error?.status ?? 502 };
}

const SLUG = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

function slugOf(value: unknown): string | null {
  const slug = text(value);
  return slug && SLUG.test(slug) ? slug : null;
}

/** `/manga/<slug>` → `<slug>`. */
export function mangaSlug(href: string | undefined): string | null {
  return href?.match(/^\/manga\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/?$/)?.[1] ?? null;
}

/** Komiku's reader lives at `/<comic slug>-<chapter slug>`, e.g. `/one-piece-chapter-10.5`. */
function chapterRef(raw: RawChapter | null | undefined, comicSlug: string): ComicChapterRef | null {
  const chapter_number = num(raw?.number);
  const slug = text(raw?.slug);
  if (chapter_number === null || !slug || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(slug)) return null;
  return {
    title: `Chapter ${chapter_number}`,
    slug: `${comicSlug}-${slug}`,
    chapter_number,
    released_at: text(raw?.published_at)?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null,
  };
}

function genresFrom(terms: RawTerm[] | undefined): ComicGenre[] {
  return (terms ?? [])
    .map((term) => {
      const slug = slugOf(term.slug);
      const name = text(term.name);
      return slug && name ? { name, slug, icon: null } : null;
    })
    .filter(isPresent);
}

function summary(raw: RawComic): ComicSummary | null {
  const title = text(raw.title);
  const slug = slugOf(raw.slug);
  if (!title || !slug) return null;
  return {
    title,
    slug,
    poster: url(Object.values(raw.thumbnail?.variants ?? {})[0]),
    type: text(raw.type?.name),
    status: text(raw.status?.name),
    // Komiku rates out of 5, our clients display out of 10.
    rating: null,
    release_year: null,
    views_count: num(raw.stats?.views_total),
    synopsis: text(raw.synopsis),
    genres: genresFrom(raw.genres),
    latest_chapter: chapterRef(raw.latest_chapter, slug),
  };
}

const summaries = (items: RawComic[] | undefined) => (items ?? []).map(summary).filter(isPresent);

export function parseHome(data: KomikuData): ComicHome {
  const tabs = Object.values(data.home?.blocks ?? {}).flatMap((block) => block.tabs ?? []);
  // Block ids are random and labels are prose, so go by each tab's "see all" link.
  const pick = (more: string) => summaries(tabs.find((tab) => tab.more === more)?.items);

  return {
    popular_manga: pick("/pustaka/popular/weekly"),
    trending_manga: pick("/pustaka/popular/daily"),
    latest_manga: pick("/pustaka"),
    // Komiku carries no novels.
    popular_novels: [],
    latest_novels: [],
  };
}

export type ComicListPage = { comics: ComicSummary[]; total: number; perPage: number };

/** Catalogue and search pages share one shape. */
export function parseListing(data: KomikuData): ComicListPage {
  const listing = data.listing ?? data.result;
  const comics = summaries(listing?.items);
  return {
    comics,
    total: num(listing?.total) ?? comics.length,
    perPage: num(listing?.per_page) || 24,
  };
}

/**
 * The catalogue's genre filter is the full genre list. Some names appear twice
 * (`horror`, `horror-2`); keep the plain slug, which holds most of the titles.
 */
export function parseGenres(data: KomikuData): ComicGenre[] {
  return genresFrom(data.listing?.filters?.genres)
    .sort((a, b) => a.name.localeCompare(b.name, "id") || a.slug.length - b.slug.length)
    .filter((genre, index, all) => genre.name !== all[index - 1]?.name);
}

/** `allChapters` replaces the page's own list, which stops at the newest 60. */
export function parseDetail(data: KomikuData, allChapters = data.chapters): ComicDetail | null {
  const comic = data.comic && summary(data.comic);
  if (!comic?.slug) return null;
  const { slug } = comic;

  const chapters = (allChapters ?? [])
    .map((chapter) => chapterRef(chapter, slug))
    .filter(isPresent)
    .sort((a, b) => b.chapter_number! - a.chapter_number!);

  return {
    ...comic,
    latest_chapter: chapters[0] ?? null,
    author: null,
    artist: null,
    rank: null,
    total_raters: null,
    chapters,
    first_chapter: chapterRef(data.comic?.first_chapter, slug) ?? chapters.at(-1) ?? null,
    related: [],
  };
}

/** Page images, already in reading order. Locked chapters carry none. */
export function parseChapterImages(data: KomikuData): string[] {
  return (data.pages?.pages ?? []).map((page) => url(page.src)).filter(isPresent);
}

/** Assemble the reader payload from the detail page and the chapter's own page. */
export function buildChapter(
  detail: ComicDetail,
  ref: ComicChapterRef,
  images: string[],
): ComicChapter | null {
  if (!images.length) return null;
  const index = detail.chapters.indexOf(ref);
  return {
    comic: { title: detail.title, slug: detail.slug, poster: detail.poster },
    title: ref.title,
    slug: ref.slug,
    chapter_number: ref.chapter_number,
    released_at: ref.released_at,
    images,
    // Chapters are newest-first, so the older chapter sits after this one.
    prev: detail.chapters[index + 1] ?? null,
    next: index > 0 ? detail.chapters[index - 1] : null,
    chapters: detail.chapters,
  };
}

function isPresent<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}
