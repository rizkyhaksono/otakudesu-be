import { NotFoundError } from "@/lib/shared/errors";
import { assertSlug, getComicBaseUrl } from "@/lib/shared/env";
import { fetchJson } from "@/lib/shared/http";
import { parseDetail, type KomikuData } from "@/lib/comic/komiku";
import komikuPage from "./page";
import type { ComicDetail } from "@/types/comic";

const REVALIDATE = 1800;

const comicDetail = async (slug: string): Promise<ComicDetail> => {
  const page = await komikuPage(`/manga/${assertSlug(slug, "comic slug")}`, REVALIDATE);
  const detail = parseDetail(page);
  if (!detail) throw new NotFoundError("Comic not found");
  if ((page.chapterTotal ?? 0) <= detail.chapters.length) return detail;

  // The page stops at the newest 60 chapters; the site loads the rest from here.
  // If that fails, those 60 are still worth serving.
  const all = await fetchJson<KomikuData>(
    `${getComicBaseUrl()}/api/comics/${detail.slug}/chapters`,
    { revalidate: REVALIDATE },
  ).catch(() => null);
  return (all?.chapters && parseDetail(page, all.chapters)) || detail;
};

export default comicDetail;
