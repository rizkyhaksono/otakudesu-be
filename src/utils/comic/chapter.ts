import { NotFoundError } from "@/lib/shared/errors";
import { buildChapter, parseChapterImages } from "@/lib/comic/komiku";
import comicDetail from "./detail";
import komikuPage from "./page";
import type { ComicChapter } from "@/types/comic";

/**
 * The public API addresses chapters by `chapter_number`; Komiku addresses them
 * by slug (`/black-clover-chapter-392`). Resolve the number against the detail
 * page's chapter list — already cached — then fetch the reader.
 */
const comicChapter = async (slug: string, chapterNumber: number): Promise<ComicChapter | null> => {
  const detail = await comicDetail(slug);
  const ref = detail.chapters.find((chapter) => chapter.chapter_number === chapterNumber);
  if (!ref) throw new NotFoundError("Chapter not found");

  return buildChapter(detail, ref, parseChapterImages(await komikuPage(`/${ref.slug}`, 3600)));
};

export default comicChapter;
