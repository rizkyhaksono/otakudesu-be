import { describe, expect, test } from "bun:test";
import { mapDetail } from "@/lib/movie/mappers";
import { fixture } from "../helpers";

const raw = () => JSON.parse(fixture("tmdb-movie-detail.json"));

describe("mapDetail watch providers", () => {
  test("merges each Indonesian provider's offers into one entry", () => {
    const watch = mapDetail(raw(), "movie")?.watch;
    expect(watch?.link).toBe("https://www.themoviedb.org/movie/27205-inception/watch?locale=ID");
    expect(watch?.providers.map(({ name, offers }) => ({ name, offers }))).toEqual([
      { name: "Netflix", offers: ["subscription"] },
      { name: "Catchplay", offers: ["subscription", "rent"] },
      { name: "Apple TV Store", offers: ["rent", "buy"] },
    ]);
    expect(watch?.providers[0]?.logo).toMatch(/^https:\/\/image\.tmdb\.org\/t\/p\/w92\/.+/);
  });

  test("a title without Indonesian providers is a normal empty result", () => {
    const item = raw();
    delete item["watch/providers"].results.ID;
    expect(mapDetail(item, "movie")?.watch).toEqual({ link: null, providers: [] });
    delete item["watch/providers"];
    expect(mapDetail(item, "movie")?.watch).toEqual({ link: null, providers: [] });
  });
});

describe("mapDetail trailer", () => {
  test("prefers an official trailer over an earlier unofficial one", () => {
    const item = raw();
    const official = item.videos.results.find((video: { official: boolean }) => video.official);
    expect(item.videos.results[0].official).toBe(false);
    expect(mapDetail(item, "movie")?.trailer).toBe(`https://www.youtube.com/watch?v=${official.key}`);
  });

  test("falls back to an unofficial trailer", () => {
    const item = raw();
    item.videos.results = item.videos.results.slice(0, 1);
    expect(mapDetail(item, "movie")?.trailer).toContain(item.videos.results[0].key);
  });
});
