import JSZip from "jszip";
import { toBase64 } from "./bytes";
import { extractTitle } from "./html";
import { RAW_BUNDLE_START, RAW_BUNDLE_END } from "./channelOutput";
import { BuildContext, ChannelConfig, PlaygroundAssetKey } from "./types";

/**
 * Bóc lại đúng resCache/baseHtml đã xử lý (nén ảnh, obfuscate, minify — bước
 * NẶNG của prepareContext) từ 1 file single-html do chính playable-builder
 * build ra (channel "common" có embedRawBundle=true — xem channelOutput.ts).
 * Nhờ vậy build ad network không cần giải nén + xử lý lại từ zip gốc, chỉ
 * cần ráp lại (assembleChannel), việc rất nhẹ.
 */
export function extractRawBundle(html: string): { baseHtml: string; resCache: Record<string, string> } {
  const startIdx = html.indexOf(RAW_BUNDLE_START);
  const endIdx = html.indexOf(RAW_BUNDLE_END);
  if (startIdx === -1 || endIdx === -1) {
    throw new Error(
      "File html này không phải bản single-html do playable-builder tạo ra (thiếu bundle marker) — không thể build ad network từ đây, hãy build lại từ input zip gốc.",
    );
  }

  const scriptBlock = html.slice(startIdx + RAW_BUNDLE_START.length, endIdx);
  const baseHtml = html.slice(0, startIdx) + html.slice(endIdx + RAW_BUNDLE_END.length);

  // Xem channelOutput.ts: bodyScriptInline nối bằng ";", đoạn window.__res=<json>
  // luôn theo ngay sau bởi ";window.playable_builder_channel=" (xem getCommonScript).
  const resMatch = scriptBlock.match(/window\.__res=(\{[\s\S]*\});+\s*window\.playable_builder_channel\s*=\s*"/);
  if (!resMatch) {
    throw new Error("Không đọc được window.__res trong file html — bundle có thể đã bị chỉnh sửa/hỏng.");
  }

  let resCache: Record<string, string>;
  try {
    resCache = JSON.parse(resMatch[1]);
  } catch {
    throw new Error("window.__res trong file html không phải JSON hợp lệ — bundle có thể đã bị chỉnh sửa/hỏng.");
  }

  return { baseHtml, resCache };
}

// Link store hard-code trong game: đọc tới hết chuỗi (dừng ở dấu nháy/khoảng trắng/`\`/`<>`/backtick/`)`) để lấy
// đủ query `&hl=..`, `%..`, `#..`. Gồm cả dạng deeplink `market://` / `itms-apps://` và domain cũ itunes.apple.com.
const URL_TAIL = "[^\\s\"'`<>\\\\)]*";
const PLAY_STORE_URL_PATTERN = new RegExp(
  `(?:https?:\\/\\/play\\.google\\.com\\/store\\/apps|market:\\/\\/details)${URL_TAIL}`,
  "g",
);
const APP_STORE_URL_PATTERN = new RegExp(
  `(?:https?:\\/\\/(?:apps|itunes)\\.apple\\.com\\/|itms-apps:\\/\\/)${URL_TAIL}`,
  "g",
);

/**
 * Thay THẲNG link Play Store/App Store hard-code sẵn trong JS + JSON (scene/prefab — link set ở Inspector của
 * Cocos nằm ở đây) của chính game (resCache) bằng link của
 * Game hiện tại (androidUrl/iosUrl, tra theo packageName) — đây là cách game thật sự đọc link (vd truyền
 * thẳng vào `window.super_html.download(url)`), không phải qua `window.super_html.google_play_url`/
 * `appstore_url` (2 property đó chỉ là fallback khi game gọi `download()` không kèm url — xem
 * channelOutput.ts's getStoreUrlScript). Không có gì để thay (game cũ không hard-code link nào) thì giữ
 * nguyên, không tự chèn mới. Trả về resCache MỚI (không mutate input) vì input là bundle gốc dùng lại cho
 * mọi lần export sau.
 */
function patchStoreUrlsInResCache(
  resCache: Record<string, string>,
  storeUrls: { androidUrl: string | null; iosUrl: string | null },
): Record<string, string> {
  // null = không quản lý link nền tảng đó (giữ nguyên); chuỗi (kể cả "" — Game chưa có link) = thay bằng đúng giá trị đó.
  if (storeUrls.androidUrl === null && storeUrls.iosUrl === null) return resCache;
  const patched: Record<string, string> = {};
  for (const key of Object.keys(resCache)) {
    let content = resCache[key];
    const lowerKey = key.replace(/^@/, "").toLowerCase();
    if (lowerKey.endsWith(".js") || lowerKey.endsWith(".json")) {
      if (storeUrls.androidUrl !== null) content = content.replace(PLAY_STORE_URL_PATTERN, storeUrls.androidUrl);
      if (storeUrls.iosUrl !== null) content = content.replace(APP_STORE_URL_PATTERN, storeUrls.iosUrl);
    }
    patched[key] = content;
  }
  return patched;
}

/** Quét lại đúng 2 pattern link Play Store / App Store trong resCache — giống extractInjectHtml (resourceCache.ts) nhưng chạy trên resCache đã có sẵn thay vì quét file gốc. */
function scanUnityInjectHtml(resCache: Record<string, string>): string {
  const patterns = [/https:\/\/play.google.com\/store\/apps[a-zA-Z0-9.\/?=\-_]*/, /https:\/\/apps.apple.com\/[a-zA-Z0-9.\/=\-_]*/];
  let unityInjectHtml = "";
  for (const key of Object.keys(resCache)) {
    if (!key.replace(/^@/, "").toLowerCase().endsWith(".js")) continue;
    for (const pattern of patterns) {
      const match = resCache[key].match(pattern);
      if (match && match.length > 0) {
        if (unityInjectHtml) unityInjectHtml += "\n";
        unityInjectHtml += "<!-- " + match[0] + " -->";
      }
    }
  }
  return unityInjectHtml;
}

/**
 * Giống nửa sau của buildResourceBundle (resourceCache.ts) — nén resCache
 * vào 1 zip base64 dùng chung cho các channel htmlCompression=true. Tách
 * riêng ở đây (không dùng chung code với buildResourceBundle) vì resCache ở
 * đây đã là bản CUỐI (đã có cc.adapter.js, đã prefix "@" cho preload script
 * từ lần build gốc) — không cần mutate lại, chỉ cần đóng gói.
 */
async function packageResourceCache(resCache: Record<string, string>): Promise<string> {
  const enableZip: Record<string, boolean> = {};
  await Promise.all(
    Object.keys(resCache).map(async (key) => {
      const content = resCache[key];
      const zip = new JSZip();
      zip.file(key, content, { compression: "DEFLATE" });
      const buf = await zip.generateAsync({ type: "uint8array" });
      const ratio = Number((toBase64(buf).length / content.length).toFixed(2));
      enableZip[key] = ratio < 1;
    }),
  );

  const resNoZip: Record<string, string> = {};
  const zip = new JSZip();
  for (const key of Object.keys(resCache)) {
    if (enableZip[key]) zip.file(key, resCache[key], { compression: "DEFLATE" });
    else resNoZip[key] = resCache[key];
  }

  if (Object.keys(zip.files).length === 0) return "";
  zip.file("__res", JSON.stringify(resNoZip), { compression: "DEFLATE" });
  const buf = await zip.generateAsync({ type: "uint8array" });
  return toBase64(buf);
}

export interface RawBundleBuildOptions {
  /** Lọc theo tên channel (mặc định: build hết CHANNELS). */
  networks?: string[];
}

export interface RawBundleAssembleResult {
  channels: ChannelConfig[];
  ctx: BuildContext;
}

/**
 * Dựng lại 1 BuildContext "giả" đủ dùng cho assembleChannel/writeChannelOutputs từ 1 file single-html có
 * sẵn — bỏ qua hẳn bước giải nén + xử lý resource (đã làm 1 lần lúc build single-html). `storeUrls` (nếu
 * có) patch thẳng vào resCache TRƯỚC khi tính zipBase64/unityInjectHtml — xem patchStoreUrlsInResCache.
 * `playgroundAssetKeys` không bóc lại được từ chính html (extractRawBundle chỉ giữ resCache, vứt hết phần
 * script đã nhúng) — caller (BuildsService.exportBuild) tự truyền vào từ `Build.fieldsRegistry` đã có sẵn
 * trong DB, không cần quét lại gì cả.
 */
export async function prepareContextFromSingleHtml(
  html: string,
  outputDir: string,
  storeUrls: { androidUrl: string | null; iosUrl: string | null } = { androidUrl: null, iosUrl: null },
  playgroundAssetKeys: PlaygroundAssetKey[] = [],
): Promise<BuildContext> {
  const { baseHtml, resCache: rawResCache } = extractRawBundle(html);
  const resCache = patchStoreUrlsInResCache(rawResCache, storeUrls);

  const zipBase64 = await packageResourceCache(resCache);

  return {
    inputDir: "",
    outputDir,
    engineVersion: "34x",
    isObfuscator: true,
    isMinJs: true,
    isMinCss: true,
    offsetKey: 0,
    filteredFiles: new Set(),
    sourcePatches: new Map(),
    pngMode: "off",
    noCompressPaths: new Set(),
    title: extractTitle(baseHtml),
    baseHtml,
    resCache,
    zipRatio: {},
    resNoZip: {},
    zipBase64,
    preloadScripts: [],
    unityInjectHtml: scanUnityInjectHtml(resCache),
    storeUrls,
    playgroundAssetKeys,
  };
}
