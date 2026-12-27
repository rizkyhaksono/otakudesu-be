import { parseGenres } from "@/lib/comic/komiku";
import komikuPage from "./page";
import type { ComicGenre } from "@/types/comic";

/**
 * Komiku has no genre index; the catalogue's filter list is the full set. Same
 * URL and lifetime as the first catalogue page, so the two share a cache entry.
 */
const comicGenres = async (): Promise<ComicGenre[]> => parseGenres(await komikuPage("/pustaka", 1800));

export default comicGenres;
