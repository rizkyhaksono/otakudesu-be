import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { __resetHttpCache } from "@/lib/shared/http";
import { __resetNews, newsPage } from "@/utils/news";
import { fixture } from "../helpers";

const realFetch = globalThis.fetch;

beforeEach(() => {
  __resetHttpCache();
  __resetNews();
  globalThis.fetch = (async () =>
    new Response(fixture("news-feed.xml"), {
      headers: { "Content-Type": "application/rss+xml" },
    })) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("newsPage", () => {
  test("20 per page, newest first", async () => {
    const page = await newsPage();
    expect(page.items.length).toBe(20);
    expect(page.per_page).toBe(20);
    expect(page.has_next).toBe(true);
    const times = page.items.map((item) => Date.parse(item.published_at ?? ""));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  test("pages do not overlap and the last one has no next", async () => {
    const first = await newsPage(1, 20);
    const second = await newsPage(2, 20);
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id);
    const last = await newsPage(Math.ceil(first.total / 20), 20);
    expect(last.has_next).toBe(false);
    expect(last.items.length).toBeGreaterThan(0);
  });
});
