import { describe, expect, test } from "bun:test";
import { parseEpisodeLink, parseSearch, parseServers } from "@/lib/anime/sources/anoboy";
import { MATCH_THRESHOLD, titleScore } from "@/lib/anime/sources/types";
import { fixture } from "../../helpers";

describe("anoboy parsers", () => {
  test("parseSearch reads the series cards, not the nav links", () => {
    const results = parseSearch(fixture("anoboy-search.html"));
    expect(results).toEqual([
      {
        title: "Sousou no Frieren 2nd Season",
        url: "https://anoboy.be/anime/sousou-no-frieren-2nd-season/",
      },
    ]);
    expect(titleScore("Sousou no Frieren Season 2", results[0]!.title)).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
    expect(titleScore("Sousou no Frieren", results[0]!.title)).toBe(0);
  });

  test("parseEpisodeLink matches the exact episode number", () => {
    const html = fixture("anoboy-series.html");
    expect(parseEpisodeLink(html, 1)).toBe(
      "https://anoboy.be/sousou-no-frieren-2nd-season-episode-1-subtitle-indonesia/",
    );
    expect(parseEpisodeLink(html, 10)).toBe(
      "https://anoboy.be/sousou-no-frieren-2nd-season-episode-10-subtitle-indonesia/",
    );
    expect(parseEpisodeLink(html, 99)).toBeNull();
  });

  test("parseServers decodes base64 iframes and dedupes", () => {
    expect(parseServers(fixture("anoboy-episode.html"))).toEqual([
      { quality: "auto", url: "https://upbolt.to/e/nodg42rs1jqz" },
    ]);
  });

  test("parseServers reads quality from the label and skips junk", () => {
    const opt = (label: string, iframe: string) =>
      `<option value="${Buffer.from(iframe).toString("base64")}">${label}</option>`;
    const html = `<select class="mirror"><option value="">Select</option>
      ${opt("Mega 720p", '<iframe src="https://a.test/e/1?x=1&amp;y=2"></iframe>')}
      ${opt("bad", "<iframe src=\"javascript:alert(1)\"></iframe>")}</select>`;
    expect(parseServers(html)).toEqual([{ quality: "720p", url: "https://a.test/e/1?x=1&y=2" }]);
  });
});
