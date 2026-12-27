import { afterEach, describe, expect, test } from "bun:test";
import { extractVideo, inspectMirror } from "@/lib/anime/directVideo";
import { titleScore } from "@/lib/anime/sources/types";
import { fixture } from "../helpers";

describe("extractVideo", () => {
  test("finds the odcdn MP4", () => {
    expect(extractVideo(fixture("desustream-odcdn.html"))).toEqual({
      url: "https://cdn.odcloud.net/anime/Otakudesu.io_KnJ.S2--01_720p.mp4",
      type: "mp4",
    });
  });

  test("finds the archive.org MP4 in a playerjs config", () => {
    expect(extractVideo(fixture("desustream-arcg.html"))?.url).toBe(
      "https://archive.org/download/suatu-hari-dari-jauh-datang-seorandwa/Otakudesu.io_KnJ.S2--01_720p.mp4",
    );
  });

  test("rejects IP-locked googlevideo and doubled archive paths", () => {
    const html = `<source src="https://rr1.googlevideo.com/videoplayback?ip=1.2.3.4&amp;x=1.mp4">
      file:"https://archive.org/download/https://archive.org/x.mp4"`;
    expect(extractVideo(html)).toBeNull();
  });

  test("detects HLS and decodes entities", () => {
    expect(extractVideo(`src="https://cdn.test/a/index.m3u8?t=1&amp;e=2"`)).toEqual({
      url: "https://cdn.test/a/index.m3u8?t=1&e=2",
      type: "hls",
    });
  });

  test("returns null without a video", () => {
    expect(extractVideo("<html><iframe src=x></iframe></html>")).toBeNull();
  });
});

describe("inspectMirror", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  // An IP literal keeps the SSRF guard off the network (no DNS lookup).
  const inspect = (html: string) => {
    globalThis.fetch = (async () => new Response(html)) as unknown as typeof fetch;
    return inspectMirror("http://8.8.8.8/embed");
  };

  test("a removed video served with status 200 is not embeddable", async () => {
    expect(await inspect(fixture("mp4upload-removed.html"))).toEqual({ embeddable: false, video: null });
  });

  test("a live player that merely mentions the error stays embeddable", async () => {
    const html = `<title>Watch episode 2</title><script>onError("File not found or removed")</script>`;
    expect((await inspect(html)).embeddable).toBe(true);
  });
});

describe("titleScore", () => {
  test("matches season spellings", () => {
    expect(titleScore("Koori no Jouheki Season 2", "Koori no Jouheki 2nd Season Sub Indo")).toBe(1);
    expect(titleScore("Sousou no Frieren Season 1", "Sousou no Frieren")).toBe(1);
  });

  test("different seasons never match", () => {
    expect(titleScore("Sousou no Frieren", "Sousou no Frieren 2nd Season")).toBe(0);
    expect(titleScore("Kimetsu no Yaiba", "Kimetsu no Yaiba S3")).toBe(0);
  });

  test("unrelated titles score low", () => {
    expect(titleScore("One Piece", "One Punch Man")).toBeLessThan(0.6);
  });
});
