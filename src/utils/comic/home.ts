import { parseHome } from "@/lib/comic/komiku";
import komikuPage from "./page";
import type { ComicHome } from "@/types/comic";

const comicHome = async (): Promise<ComicHome> => parseHome(await komikuPage("", 300));

export default comicHome;
