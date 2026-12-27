import { tmdb } from "@/lib/movie/tmdb";
import { mapSummaries } from "@/lib/movie/mappers";
import type { MediaType, MovieGenre, MovieSummary } from "@/types/movie";

export const movieGenres = async (): Promise<{ movie: MovieGenre[]; tv: MovieGenre[] }> => {
  const [movie, tv] = await Promise.all([
    tmdb<{ genres?: MovieGenre[] }>("/genre/movie/list", {}, 86_400),
    tmdb<{ genres?: MovieGenre[] }>("/genre/tv/list", {}, 86_400),
  ]);

  // TMDB's Indonesian list labels both Crime and War "Kejahatan".
  const named = (movie?.genres ?? []).map((genre) =>
    genre.id === 10752 && genre.name === "Kejahatan" ? { ...genre, name: "Perang" } : genre,
  );
  return { movie: named, tv: tv?.genres ?? [] };
};

/** Titles in any of the given genres. */
export const discoverByGenre = async (
  genreIds: number[],
  page = 1,
  mediaType: MediaType = "movie",
  topRated = false,
): Promise<{ page: number; total_pages: number; results: MovieSummary[] }> => {
  const raw = await tmdb<{ page?: number; total_pages?: number; results?: unknown[] }>(
    `/discover/${mediaType}`,
    {
      with_genres: genreIds.join("|"),
      page,
      sort_by: topRated ? "vote_average.desc" : "popularity.desc",
      // Otherwise a single 10/10 vote tops the list. TMDB's own top-rated charts use this threshold.
      "vote_count.gte": topRated ? 200 : undefined,
    },
  );

  return {
    page: raw?.page ?? page,
    // TMDB caps paging at 500 regardless of what it reports.
    total_pages: Math.min(raw?.total_pages ?? 0, 500),
    results: mapSummaries(raw?.results, mediaType),
  };
};
