// Toàn bộ bước export, chạy trong worker.
import JSZip from "jszip";
import { buildNetworksFromHtml } from "../pipeline/builder";
import type { AssetFieldKey, VariantPayload } from "../shared/playground";
import { buildExportFileName, bundleFileName, sanitizeExportNamePart } from "../shared/export-naming";
import { injectConfigIntoHtml, injectConfigIntoZip, resolveConfig } from "./config";

export interface ExportInfo {
  htmlUrl: string;
  buildName: string;
  shortName: string;
  storeUrls: { androidUrl: string; iosUrl: string };
  assetKeys: AssetFieldKey[];
  variants: VariantPayload[];
}

export interface ExportFile {
  fileName: string;
  contentType: string;
  content: BlobPart;
}

export interface VariantFile {
  fileName: string;
  folder: string;
  kind: "html" | "zip";
  content: string | Uint8Array;
}

/** Mỗi network × mỗi biến thể thành 1 file đã vá config và đặt tên. */
export async function buildVariantFiles(html: string, info: ExportInfo, networks: string[], email: string): Promise<VariantFile[]> {
  const base = await buildNetworksFromHtml(html, networks, info.storeUrls, info.assetKeys);
  if (base.length === 0) throw new Error(`Không build được artifact nào cho network: ${networks.join(", ")}`);

  const files: VariantFile[] = [];
  for (const variant of info.variants) {
    const config = await resolveConfig(variant, info.assetKeys);
    for (const a of base) {
      files.push({
        fileName: buildExportFileName({
          buildName: info.buildName,
          gameShortName: info.shortName,
          variantName: variant.name,
          email,
          channelName: a.channelName,
          extension: a.kind,
        }),
        folder: sanitizeExportNamePart(variant.name),
        kind: a.kind,
        content: a.kind === "html" ? injectConfigIntoHtml(a.content as string, config) : await injectConfigIntoZip(a.content as Uint8Array, config),
      });
    }
  }

  return files;
}

export async function runExport(html: string, info: ExportInfo, networks: string[], email: string): Promise<ExportFile> {
  const files = await buildVariantFiles(html, info, networks, email);
  if (files.length === 1) {
    const [only] = files;
    return { fileName: only.fileName, contentType: only.kind === "html" ? "text/html" : "application/zip", content: only.content as BlobPart };
  }
  const bundle = new JSZip();
  for (const f of files) {
    bundle.file(info.variants.length > 1 ? `${f.folder}/${f.fileName}` : f.fileName, f.content, {
      compression: f.kind === "zip" ? "STORE" : "DEFLATE",
    });
  }
  return { fileName: bundleFileName(info.buildName), contentType: "application/zip", content: await bundle.generateAsync({ type: "blob" }) };
}
