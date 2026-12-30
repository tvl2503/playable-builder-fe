export type EngineVersion = "24x" | "34x";

/**
 * "off": giữ nguyên PNG gốc. "palette": nén PNG bằng lượng tử hoá màu, có ngưỡng an toàn
 * (giữ định dạng PNG). "lossy": nén PNG mạnh hơn kiểu tinypng.com (libimagequant, không có
 * ngưỡng an toàn — ưu tiên size, giữ định dạng/alpha PNG). "webp": chuyển sang WebP (nén mạnh
 * nhất, đổi định dạng).
 */
export type PngMode = "off" | "palette" | "lossy" | "webp";

export interface ChannelConfig {
  name: string;
  shortName?: string;
  configName?: string;
  enable?: boolean;
  htmlCompression?: boolean;
  outZip?: boolean;
  splitRes?: boolean;
  htmlName?: string;
  zipName?: string;
  /** Chỉ bật cho channel "single" (common, không nén) — bọc thêm marker quanh script injected
   * để sau này rebuildFromSingleHtml.ts có thể bóc lại đúng resCache/baseHtml từ chính file .html
   * đã build ra, không cần build lại từ input zip gốc. Xem pipeline/rawBundle.ts. */
  embedRawBundle?: boolean;
}

export interface ZipRatioInfo {
  ratio: number;
  enableZip: boolean;
}

/** Khớp @playgroundAsset field: group/prop giống key trong playgroundConfig, kind = "spriteFrame"|"audioClip" (ASSET_RUNTIME_KINDS ở playgroundFields.ts). */
export interface PlaygroundAssetKey {
  group: string;
  prop: string;
  kind: string;
}

export interface BuildOptions {
  /** Lọc theo tên channel (mặc định: build hết CHANNELS). */
  networks?: string[];
  isObfuscator?: boolean;
  /** Chỉ áp dụng khi isObfuscator=false. */
  isMinJs?: boolean;
  isMinCss?: boolean;
  /** Mặc định "off" (giữ nguyên hành vi cũ) — chỉ bật khi caller chủ động chọn nén ảnh. */
  pngMode?: PngMode;
  /** relPath các ảnh PNG muốn giữ nguyên (không nén), bất kể pngMode chung. */
  noCompressPaths?: string[];
  /** Link Google Play/App Store của game — inject đè lên window.super_html.google_play_url/appstore_url lúc export (xem channelOutput.ts's assembleChannel). */
  storeUrls?: { androidUrl?: string | null; iosUrl?: string | null };
}

/** Trạng thái xuyên suốt 1 lần build, truyền qua từng bước xử lý. */
export interface BuildContext {
  inputDir: string;
  outputDir: string;
  engineVersion: EngineVersion;
  isObfuscator: boolean;
  isMinJs: boolean;
  isMinCss: boolean;
  /** "oasjidx": vị trí chèn ký tự watermark vào các data-uri (runtime common.js tự bóc lại theo offset này). */
  offsetKey: number;
  /** Các file đã được inline trực tiếp (css/font/script json) -> bỏ qua khi quét resource. */
  filteredFiles: Set<string>;
  /** Nội dung .js đã patch sẵn (wrap default value của @playgroundField thành lookup config) theo file path, đọc trước khi obfuscate/minify. */
  sourcePatches: Map<string, string>;
  pngMode: PngMode;
  /** relPath các ảnh PNG muốn giữ nguyên (không nén), bất kể pngMode chung — xem readDataUriOptimized ở resourceCache.ts. */
  noCompressPaths: Set<string>;
  title: string;
  baseHtml: string;
  resCache: Record<string, string>;
  zipRatio: Record<string, ZipRatioInfo>;
  resNoZip: Record<string, string>;
  zipBase64: string;
  preloadScripts: string[];
  unityInjectHtml: string;
  /** Null = không override (game bundle tự lo, hoặc không có link nào) — xem BuildOptions.storeUrls. */
  storeUrls: { androidUrl: string | null; iosUrl: string | null };
  /** Field @playgroundAsset của build này — dùng để runtime (channelOutput.ts's __pgPrefetchAssets) biết prefetch sẵn asset nào ngay từ đầu trang, trước khi engine kịp load xong (xem PLAYGROUND_ASSET_PLAN.md). */
  playgroundAssetKeys: PlaygroundAssetKey[];
}
