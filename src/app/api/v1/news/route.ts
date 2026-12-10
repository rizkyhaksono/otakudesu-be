import { news, newsPage } from "@/utils/news";
import { apiHandler } from "@/lib/shared/apiHandler";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  // `q` narrows the feed to the items about one title — used by anime pages.
  const q = params.get("q")?.slice(0, 120) ?? undefined;
  const limit = Math.min(Math.max(Number(params.get("limit")) || 0, 0), 100) || undefined;

  // `page` switches to the paginated shape: { items, page, per_page, total, has_next }.
  if (params.has("page")) {
    const page = Math.min(Math.max(Math.trunc(Number(params.get("page"))) || 1, 1), 500);
    const perPage = Math.min(Math.max(Math.trunc(Number(params.get("per_page"))) || 20, 1), 50);
    return apiHandler(() => newsPage(page, perPage), { sMaxAge: 1800, staleWhileRevalidate: 7200 });
  }

  return apiHandler(() => news({ q, limit }), { sMaxAge: 1800, staleWhileRevalidate: 7200 });
}
