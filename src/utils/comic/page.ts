import { UpstreamError } from "@/lib/shared/errors";
import { getComicBaseUrl } from "@/lib/shared/env";
import { fetchJson } from "@/lib/shared/http";
import { mangaSlug, parsePage, type KomikuData } from "@/lib/comic/komiku";

/**
 * Data behind one Komiku page. Komiku renamed many titles
 * (`black-clover-indonesia` is now `black-clover`) and answers the old slug with
 * a redirect, so follow one of those to keep saved links working.
 *
 * shortcut: Komiku reports errors with HTTP 200, so a failed page stays cached
 * for `revalidate`; cache by parsed status if that ever shows up.
 */
export default async function komikuPage(
  path: string,
  revalidate: number,
  query = "",
  followRename = true,
): Promise<KomikuData> {
  const url = `${getComicBaseUrl()}${path}/__data.json${query && `?${query}`}`;
  const page = parsePage(await fetchJson<unknown>(url, { revalidate }));
  if (page.data) return page.data;

  const renamed = mangaSlug(page.redirect);
  if (renamed && followRename) return komikuPage(`/manga/${renamed}`, revalidate, "", false);
  throw UpstreamError.failed(url, page.status ?? 502);
}
