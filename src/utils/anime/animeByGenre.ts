import mergeGenrePages from "@/lib/anime/mergeGenrePages";
import scrapeAnimeByGenre from "@/lib/anime/scrapeAnimeByGenre";
import { assertSlug, getAnimeBaseUrl } from "@/lib/shared/env";
import { fetchHtml } from "@/lib/shared/http";

/** Anime in any of the given genres. Upstream lists one genre at a time, so this is one request per genre. */
const animeByGenre = async (genres: string[], page: number | string = 1) => {
  const baseUrl = getAnimeBaseUrl();
  const pages = await Promise.all(
    genres.map(async (genre) => {
      const html = await fetchHtml(`${baseUrl}/genres/${assertSlug(genre, "genre")}/page/${page}`, {
        revalidate: 1800,
      });
      return scrapeAnimeByGenre(html, baseUrl);
    }),
  );
  return mergeGenrePages(genres, pages);
};

export default animeByGenre;
