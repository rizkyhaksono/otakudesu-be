import { describe, expect, test } from "bun:test";
import mergeGenrePages from "@/lib/anime/mergeGenrePages";

const item = (slug: string, ...genres: string[]) => ({ slug, genres: genres.map((name) => ({ slug: name })) });
const pages = (last: number) => ({ current_page: 1, last_visible_page: last });

describe("mergeGenrePages", () => {
  test("a title in several chosen genres is listed once, under the first of them", () => {
    const merged = mergeGenrePages(
      ["action", "comedy"],
      [
        { anime: [item("a", "action"), item("both", "action", "comedy")], pagination: pages(2) },
        { anime: [item("both", "action", "comedy"), item("c", "comedy")], pagination: pages(5) },
      ],
    );
    expect(merged.anime.map((anime) => anime.slug)).toEqual(["a", "both", "c"]);
  });

  test("paging runs to the end of the longest genre", () => {
    const list = (pagination: ReturnType<typeof pages> | false) => ({ anime: [item("a", "action")], pagination });
    expect(mergeGenrePages(["a", "b"], [list(pages(2)), list(pages(5))]).pagination).toEqual(pages(5));
    expect(mergeGenrePages(["a", "b"], [list(false), list(pages(5))]).pagination).toEqual(pages(5));
    expect(mergeGenrePages(["a"], [list(false)]).pagination).toBe(false);
  });
});
