import { parseGenres, parseListing } from "@/lib/comic/komiku";
import comicGenres from "./genres";
import komikuPage from "./page";
import type { ComicBrowse } from "@/types/comic";

/** The upstream catalogue, filterable by genre and type and searchable. */
export type BrowseOptions = {
  page?: number;
  /** A title matches when it has any of these. */
  genres?: string[];
  search?: string;
  /** Manga · Manhwa · Manhua. */
  type?: string;
  sort?: string;
};

const comicBrowse = async (options: BrowseOptions = {}): Promise<ComicBrowse> => {
  const page = options.page && options.page > 1 ? options.page : 1;
  // Sort and page are path segments upstream; the query forms redirect here.
  const pagePath = page > 1 ? `/page/${page}` : "";

  const query = new URLSearchParams();
  let path: string;
  if (options.search) {
    path = `/search${pagePath}`;
    query.set("q", options.search);
  } else {
    path = `/pustaka${options.sort === "popular" ? "/popular" : ""}${pagePath}`;
    if (options.genres?.length) query.set("genre", options.genres.join(","));
    if (options.type) query.set("tipe", options.type.toLowerCase());
  }

  const [data, searchGenres] = await Promise.all([
    komikuPage(path, options.search ? 300 : 1800, query.toString()),
    // Only catalogue pages carry the genre list.
    options.search ? comicGenres() : null,
  ]);
  const { comics, total, perPage } = parseListing(data);

  return {
    pagination: {
      current_page: page,
      last_page: Math.max(1, Math.ceil(total / perPage)),
      per_page: perPage,
      total,
    },
    genres: searchGenres ?? parseGenres(data),
    comics,
  };
};

export default comicBrowse;
