import { tmdb } from "@/lib/movie/tmdb";
import { mapDetail } from "@/lib/movie/mappers";
import type { MediaType, MovieDetail } from "@/types/movie";

const movieDetail = async (id: number, mediaType: MediaType): Promise<MovieDetail | null> => {
  const raw = await tmdb<Record<string, unknown>>(`/${mediaType}/${id}`, {
    append_to_response: "credits,videos,external_ids,watch/providers",
    // Without this TMDB only returns videos in TMDB_LANGUAGE, and few trailers are Indonesian.
    include_video_language: "id,en,null",
  });
  if (!raw) return null;
  return mapDetail(raw, mediaType);
};

export default movieDetail;
