import { z } from "zod";
import { findAllSources } from "@/lib/anime/sources";
import { apiHandler } from "@/lib/shared/apiHandler";
import { keywordSchema, parse } from "@/lib/shared/validate";

const episodeSchema = z.coerce.number().int().min(0).max(5000);

/** Extra servers for one episode from other anime sites. Always 200, possibly []. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;

  return apiHandler(async () => {
    const title = parse(keywordSchema, params.get("title") ?? "", "title");
    const episode = parse(episodeSchema, params.get("episode") ?? "", "episode");
    return { mirrors: await findAllSources(title, episode) };
  }, {
    sMaxAge: 3600,
    staleWhileRevalidate: 7200,
  });
}
