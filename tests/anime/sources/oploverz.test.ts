import { describe, expect, test } from "bun:test";
import {
  directVideo,
  parseEpisode,
  parseSearch,
  qualityOf,
  searchQueries,
} from "@/lib/anime/sources/oploverz";
import { fixture } from "../../helpers";

const search = JSON.parse(fixture("oploverz-search.json"));

describe("oploverz", () => {
  test("search picks the right season", () => {
    expect(parseSearch(search, "Sasaki to Pii-chan Season 2")).toBe("sasaki-to-pii-chan-s2");
    expect(parseSearch(search, "Sasaki to Pii-chan")).toBe("sasaki-to-pii-chan-s1");
    expect(parseSearch(search, "Sasaki to Pii-chan Season 3")).toBeNull();
    expect(parseSearch(search, "Frieren")).toBeNull();
  });

  test("search queries drop season markers and subtitles", () => {
    expect(searchQueries("Koori no Jouheki Season 2 Sub Indo")).toEqual(["Koori no Jouheki", "Koori no"]);
    expect(searchQueries("Sasaki to Pii-chan 2nd Season")).toEqual(["Sasaki to Pii-chan", "Sasaki to"]);
    expect(searchQueries("Tensei Shitara: Slime")).toEqual(["Tensei Shitara"]);
  });

  test("episode servers come from the inlined streamUrl list", () => {
    const servers = parseEpisode(fixture("oploverz-episode.html"));
    expect(servers).toEqual([
      { label: "Nonton Online 480p", url: "https://player.abyssplayer.com/uQ12KPeVL" },
      { label: "Nonton Online 720p", url: "https://player.abyssplayer.com/cXNYNbA08" },
      { label: "Nonton Online 1080p", url: "https://player.abyssplayer.com/MPvCTkh5_" },
    ]);
    expect(servers.map((s) => qualityOf(s.label))).toEqual(["480p", "720p", "1080p"]);
  });

  test("falls back to iframes, drops non-https", () => {
    const html = `<iframe src="https://a.test/e/1"></iframe><iframe src="http://b.test/e/2"></iframe>`;
    expect(parseEpisode(html)).toEqual([{ label: "", url: "https://a.test/e/1" }]);
    expect(parseEpisode("<html></html>")).toEqual([]);
  });

  test("quality and direct file detection", () => {
    expect(qualityOf("HD")).toBe("auto");
    expect(directVideo("https://cdn.test/a.mp4?t=1")).toEqual({ url: "https://cdn.test/a.mp4?t=1", type: "mp4" });
    expect(directVideo("https://cdn.test/x/master.m3u8")?.type).toBe("hls");
    expect(directVideo("https://player.abyssplayer.com/mp4abc")).toBeNull();
  });
});
