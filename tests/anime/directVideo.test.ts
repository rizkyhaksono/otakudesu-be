import { describe, expect, test } from "bun:test";
import { extractVideo } from "@/lib/anime/directVideo";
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
