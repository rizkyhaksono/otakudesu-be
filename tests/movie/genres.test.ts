import { afterEach, beforeEach, expect, test } from "bun:test";
import { __resetHttpCache } from "@/lib/shared/http";
import movieList from "@/utils/movie/list";

const realFetch = globalThis.fetch;
const realToken = process.env.TMDB_ACCESS_TOKEN;
let requested: URL[] = [];

beforeEach(() => {
  __resetHttpCache();
  process.env.TMDB_ACCESS_TOKEN = "test";
  requested = [];
  globalThis.fetch = (async (input: string) => {
    requested.push(new URL(input));
    return Response.json({ page: 1, total_pages: 1001, results: [{ id: 1, title: "A" }] });
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realToken === undefined) delete process.env.TMDB_ACCESS_TOKEN;
  else process.env.TMDB_ACCESS_TOKEN = realToken;
});

test("genres turn a category into a filtered listing that matches any of them", async () => {
  const page = await movieList("popular", 1, [12, 28]);
  expect(requested[0]!.pathname).toEndWith("/discover/movie");
  expect(requested[0]!.searchParams.get("with_genres")).toBe("12|28");
  expect(requested[0]!.searchParams.get("sort_by")).toBe("popularity.desc");
  expect(page.results.length).toBe(1);
  // TMDB rejects pages past 500.
  expect(page.total_pages).toBe(500);
});

test("top-rated series keep their order and need a real number of votes", async () => {
  await movieList("tv-top-rated", 1, [35]);
  expect(requested[0]!.pathname).toEndWith("/discover/tv");
  expect(requested[0]!.searchParams.get("sort_by")).toBe("vote_average.desc");
  expect(Number(requested[0]!.searchParams.get("vote_count.gte"))).toBeGreaterThan(0);
});

test("without genres the category listing is unchanged", async () => {
  await movieList("popular", 2);
  expect(requested[0]!.pathname).toEndWith("/movie/popular");
});
