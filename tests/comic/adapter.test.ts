import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fixture } from "../helpers";
import { __resetHttpCache } from "@/lib/shared/http";
import {
  buildChapter,
  parseChapterImages,
  parseDetail,
  parseGenres,
  parseHome,
  parseListing,
  parsePage,
  type KomikuData,
} from "@/lib/comic/komiku";
import comicBrowse from "@/utils/comic/browse";
import comicChapter from "@/utils/comic/chapter";
import comicDetail from "@/utils/comic/detail";

const json = (name: string) => JSON.parse(fixture(name));
const data = (name: string): KomikuData => parsePage(json(name)).data!;

describe("page payload", () => {
  test("resolves shared references and special values", () => {
    const page = parsePage({
      type: "data",
      nodes: [
        { type: "skip" },
        { type: "data", data: [{ chapters: 1, chapterTotal: 3, comic: -1 }, [2, 2], { number: 3 }, 7] },
        null,
      ],
    });
    expect(page.data).toEqual({ chapters: [{ number: 7 }, { number: 7 }], chapterTotal: 7, comic: undefined });
  });

  test("a reference cycle does not hang the parser", () => {
    expect(parsePage({ type: "data", nodes: [{ type: "data", data: [{ comic: 0 }] }] }).data).toBeDefined();
  });

  test("reports redirects and error nodes instead of data", () => {
    expect(parsePage(json("comic-redirect.json"))).toEqual({ status: 301, redirect: "/manga/black-clover" });
    expect(parsePage(json("comic-missing.json"))).toEqual({ status: 404 });
    expect(parsePage("<html>")).toEqual({ status: 502 });
  });
});

describe("home", () => {
  const home = parseHome(data("comic-home.json"));

  test("maps latest updates and both rankings", () => {
    expect(home.latest_manga.length).toBe(18);
    expect(home.popular_manga.length).toBe(9);
    expect(home.trending_manga.length).toBe(9);
    for (const comic of [...home.latest_manga, ...home.popular_manga, ...home.trending_manga]) {
      expect(comic.title).toBeTruthy();
      expect(comic.slug).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
      expect(comic.poster).toStartWith("https://");
      expect(comic.latest_chapter?.chapter_number).toBeNumber();
    }
  });

  test("ranking carries view counts", () => {
    expect(home.popular_manga[0]!.views_count).toBeGreaterThan(0);
  });

  test("has no novels", () => {
    expect(home.latest_novels).toEqual([]);
    expect(home.popular_novels).toEqual([]);
  });

  test("a redesigned home page yields empty lists, not a crash", () => {
    expect(parseHome({}).latest_manga).toEqual([]);
  });
});

describe("listings", () => {
  test("catalogue maps items and the real total", () => {
    const page = parseListing(data("comic-list.json"));
    expect(page.comics.length).toBe(24);
    expect(page.comics[0]!.type).toBe("Manhwa");
    expect(page.perPage).toBe(24);
    expect(page.total).toBeGreaterThan(200);
  });

  test("search uses the same shape", () => {
    const page = parseListing(data("comic-search.json"));
    expect(page.comics.map((comic) => comic.slug)).toContain("solo-leveling");
    expect(page.total).toBe(page.comics.length);
  });

  test("genres come from the catalogue filters", () => {
    const genres = parseGenres(data("comic-list.json"));
    expect(genres.length).toBeGreaterThan(20);
    expect(genres.find((genre) => genre.slug === "action")?.name).toBe("Action");
    // Upstream lists both `horror` and `horror-2` as "Horror".
    expect(new Set(genres.map((genre) => genre.name)).size).toBe(genres.length);
    expect(genres.find((genre) => genre.name === "Horror")?.slug).toBe("horror");
  });
});

describe("detail", () => {
  const detail = parseDetail(data("comic-detail.json"), json("comic-chapters.json").chapters)!;

  test("maps the comic", () => {
    expect(detail.title).toBe("Black Clover");
    expect(detail.slug).toBe("black-clover");
    expect(detail.type).toBe("Manga");
    expect(detail.status).toBe("Ongoing");
    expect(detail.genres.map((genre) => genre.slug)).toContain("action");
    expect(detail.synopsis).toContain("Asta");
  });

  test("chapters are complete, numbered and newest first", () => {
    expect(detail.chapters.length).toBe(392);
    const numbers = detail.chapters.map((chapter) => chapter.chapter_number ?? 0);
    expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
    expect(detail.chapters[0]).toEqual({
      title: "Chapter 393",
      slug: "black-clover-chapter-393",
      chapter_number: 393,
      released_at: "2026-10-11",
    });
    expect(detail.first_chapter?.chapter_number).toBe(1);
  });

  test("a page without a comic is not a comic", () => {
    expect(parseDetail({})).toBeNull();
  });
});

describe("chapter", () => {
  const detail = parseDetail(data("comic-detail.json"))!;
  const images = parseChapterImages(data("comic-chapter.json"));

  test("keeps page images in order", () => {
    expect(images.length).toBe(21);
    expect(images.every((src) => src.startsWith("https://"))).toBe(true);
    expect(images[0]).toEndWith("/1.webp");
    expect(images[20]).toEndWith("/21.webp");
  });

  test("prev / next come from the detail chapter list", () => {
    const ref = detail.chapters.find((chapter) => chapter.chapter_number === 392)!;
    const chapter = buildChapter(detail, ref, images)!;
    expect(chapter.prev?.chapter_number).toBe(391);
    expect(chapter.next?.chapter_number).toBe(393);
    expect(chapter.comic.slug).toBe("black-clover");
  });

  test("no images means no chapter", () => {
    expect(parseChapterImages({ pages: null })).toEqual([]);
    expect(buildChapter(detail, detail.chapters[0]!, [])).toBeNull();
  });
});

describe("upstream requests", () => {
  const realFetch = globalThis.fetch;
  const realBase = process.env.COMIC_BASE_URL;
  let requested: string[] = [];
  let routes: Record<string, string> = {};

  beforeEach(() => {
    __resetHttpCache();
    process.env.COMIC_BASE_URL = "https://komiku.test";
    requested = [];
    routes = {
      "/manga/black-clover-indonesia/__data.json": "comic-redirect.json",
      "/manga/black-clover/__data.json": "comic-detail.json",
      "/api/comics/black-clover/chapters": "comic-chapters.json",
      "/black-clover-chapter-2/__data.json": "comic-chapter.json",
      "/manga/tidak-ada-judul/__data.json": "comic-missing.json",
    };
    globalThis.fetch = (async (input: string) => {
      const path = input.replace("https://komiku.test", "");
      requested.push(path);
      const name = routes[path] ?? (path.startsWith("/pustaka") ? "comic-list.json" : undefined);
      return name ? new Response(fixture(name)) : new Response("nope", { status: 403 });
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realBase === undefined) delete process.env.COMIC_BASE_URL;
    else process.env.COMIC_BASE_URL = realBase;
  });

  test("an old slug follows Komiku's rename and gets every chapter", async () => {
    const detail = await comicDetail("black-clover-indonesia");
    expect(detail.slug).toBe("black-clover");
    expect(detail.chapters.length).toBe(392);
  });

  test("without the full list the latest chapters still work", async () => {
    delete routes["/api/comics/black-clover/chapters"];
    const detail = await comicDetail("black-clover");
    expect(detail.chapters.length).toBe(60);
    expect(detail.first_chapter?.chapter_number).toBe(1);
  });

  test("an early chapter is reachable through an old slug", async () => {
    const chapter = await comicChapter("black-clover-indonesia", 2);
    expect(chapter?.images.length).toBe(21);
    expect(chapter?.prev?.chapter_number).toBe(1);
  });

  test("an unknown comic is a 404", () => {
    expect(comicDetail("tidak-ada-judul")).rejects.toMatchObject({ status: 404 });
  });

  test("browse builds canonical catalogue paths and real pagination", async () => {
    const page = await comicBrowse({ page: 2, sort: "popular", genres: ["action"], type: "Manhwa" });
    expect(requested).toEqual(["/pustaka/popular/page/2/__data.json?genre=action&tipe=manhwa"]);
    expect(page.pagination.current_page).toBe(2);
    expect(page.pagination.last_page).toBe(Math.ceil(page.pagination.total / 24));
    expect(page.genres.length).toBeGreaterThan(20);
  });

  test("several genres go upstream as one comma-separated filter", async () => {
    await comicBrowse({ genres: ["action", "comedy"] });
    expect(requested).toEqual(["/pustaka/__data.json?genre=action%2Ccomedy"]);
  });

  test("search goes to the search page and still lists genres", async () => {
    routes["/search/__data.json?q=solo+leveling"] = "comic-search.json";
    const page = await comicBrowse({ search: "solo leveling" });
    expect(page.comics.length).toBeGreaterThan(0);
    expect(page.pagination.last_page).toBe(1);
    expect(page.genres.length).toBeGreaterThan(20);
  });
});
