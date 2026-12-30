// Gắn config của biến thể vào file đã build — chạy hoàn toàn trên trình duyệt (main thread hoặc worker).
import JSZip from "jszip";
import type { AssetFieldKey, PlaygroundConfig, VariantPayload } from "../shared/playground";

async function toDataUri(url: string, mimeType: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Không tải được media (HTTP ${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mimeType};base64,${btoa(bin)}`;
}

/** Thay mediaId của field asset bằng data: URI; media đã bị xoá thì bỏ override (giữ asset gốc). */
export async function resolveConfig(payload: VariantPayload, assetKeys: AssetFieldKey[]): Promise<PlaygroundConfig> {
  const result: PlaygroundConfig = Object.fromEntries(Object.entries(payload.config).map(([g, props]) => [g, { ...props }]));
  for (const { group, prop } of assetKeys) {
    const id = result[group]?.[prop];
    if (typeof id !== "string" || !id) continue;
    const media = payload.media[id];
    if (media) result[group][prop] = await toDataUri(media.url, media.mimeType);
    else delete result[group][prop];
  }
  return result;
}

export function injectConfigIntoHtml(html: string, config: PlaygroundConfig): string {
  if (Object.keys(config).length === 0) return html;
  // Escape "<" để giá trị chuỗi chứa "</script>" không phá thẻ script.
  const script = `<script>window.__playgroundConfig=${JSON.stringify(config).replace(/</g, "\\u003c")};</script>`;
  const at = html.indexOf("<head>");
  if (at === -1) return html;
  return html.slice(0, at + 6) + script + html.slice(at + 6);
}

export async function injectConfigIntoZip(data: Uint8Array, config: PlaygroundConfig): Promise<Uint8Array> {
  if (Object.keys(config).length === 0) return data;
  const zip = await JSZip.loadAsync(data);
  const htmlName = Object.keys(zip.files).find((n) => n.endsWith(".html") && !zip.files[n].dir);
  if (!htmlName) return data;
  zip.file(htmlName, injectConfigIntoHtml(await zip.files[htmlName].async("string"), config), { compression: "DEFLATE" });
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
