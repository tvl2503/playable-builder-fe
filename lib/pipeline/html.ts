import { load } from "cheerio";

export function extractTitle(html: string): string {
  const $ = load(html);
  const title = $("title").text().replace("Cocos Creator | ", "").replace(/;:.\//g, "");
  return title || "";
}
