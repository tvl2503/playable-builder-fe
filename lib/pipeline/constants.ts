import { ChannelConfig, EngineVersion } from "./types";

// Chỉ build các ad network này theo mặc định (sửa danh sách ở đây).
// Tên phải khớp "name" trong CHANNELS bên dưới.
export const NETWORKS = [
  "applovin",
  "facebook",
  "ironsource2025",
  "mintegral",
  "tiktok",
  "unity",
  "google",
];

// -------------------------------------------------------------------------
// Channel output definitions (tên file .html/.zip, có nén html hay không,
// có đóng gói zip hay không...). Copy nguyên trạng từ dist/core/build.js gốc.
// -------------------------------------------------------------------------
export const CHANNELS: ChannelConfig[] = [
  { name: "common", enable: true, embedRawBundle: true },
  { name: "common", htmlName: "min", htmlCompression: true, enable: true },
  { name: "applovin", enable: true, htmlCompression: true, shortName: "ALV" },
  {
    name: "ironsource2025",
    enable: true,
    htmlCompression: true,
    shortName: "IS",
  },
  {
    name: "mintegral",
    enable: true,
    htmlCompression: false,
    outZip: true,
    shortName: "MTG",
  },
  { name: "unity", enable: true, htmlCompression: true, shortName: "Uni" },
  { name: "chartboost", enable: true, htmlCompression: true },
  {
    name: "google",
    enable: true,
    htmlCompression: true,
    outZip: true,
    shortName: "GG",
  },
  // { name: "google", configName: "google_portrait", enable: true, htmlCompression: true, outZip: true, zipName: "portrait" },
  // { name: "google", configName: "google_landscape", enable: true, htmlCompression: true, outZip: true, zipName: "landscape" },
  // { name: "facebook", configName: "facebook", enable: true, htmlCompression: true },
  {
    name: "facebook",
    configName: "facebook",
    enable: true,
    htmlCompression: true,
    outZip: true,
    splitRes: true,
    shortName: "FB",
  },
  {
    name: "pangle",
    configName: "pangle",
    enable: true,
    htmlCompression: false,
    outZip: true,
  },
  // { name: "pangle", configName: "pangle_portrait", enable: true, htmlCompression: false, outZip: true, zipName: "portrait" },
  // { name: "pangle", configName: "pangle_landscape", enable: true, htmlCompression: false, outZip: true, zipName: "landscape" },
  { name: "liftoff", enable: true, htmlCompression: false, outZip: true },
  { name: "moloco", enable: true, htmlCompression: true },
  {
    name: "tiktok",
    enable: true,
    htmlCompression: false,
    outZip: true,
    shortName: "TT",
  },
  { name: "vungle", enable: true, htmlCompression: false, outZip: true },
  { name: "bigo", enable: true, htmlCompression: false, outZip: true },
  { name: "kwai", enable: true, htmlCompression: false, outZip: true },
  // { name: "nefta", enable: true, htmlCompression: true },
  { name: "nefta", enable: true, htmlCompression: false, outZip: true },
  {
    name: "snapchat",
    configName: "snapchat",
    enable: true,
    htmlCompression: true,
    outZip: true,
    zipName: "portrait",
  },
  {
    name: "gdt",
    configName: "gdt",
    enable: true,
    htmlCompression: true,
    outZip: true,
  },
  // { name: "gdt", configName: "gdt_portrait", enable: true, htmlCompression: true, outZip: true, zipName: "portrait" },
  // { name: "gdt", configName: "gdt_landscape", enable: true, htmlCompression: true, outZip: true, zipName: "landscape" },
  {
    name: "news_break",
    configName: "news_break",
    enable: true,
    htmlCompression: true,
  },
  { name: "inmobi", configName: "inmobi", enable: true, htmlCompression: true },
  {
    name: "yandex",
    configName: "yandex",
    enable: true,
    htmlCompression: true,
    outZip: true,
    splitRes: true,
  },
];

/** shortName viết tắt của channel (vd "applovin" -> "ALV"), dùng để chuẩn hoá tên file export. Không có thì trả nguyên channelName. */
export function getChannelShortName(channelName: string): string {
  const channel = CHANNELS.find((c) => (c.configName || c.name) === channelName);
  return channel?.shortName || channelName;
}

// Xử lý riêng, bỏ qua khi quét resource (index.html, css inline riêng, favicon).
export const PACK_FILTER_EXTS = new Set([".ico", ".html", ".css"]);

// Đọc nguyên văn dạng text (không base64) khi đóng gói vào resource cache.
export const STRING_EXTS = new Set([
  ".txt",
  ".xml",
  ".vsh",
  ".fsh",
  ".atlas",
  ".tmx",
  ".tsx",
  ".json",
  ".ExportJson",
  ".plist",
  ".fnt",
  ".js",
  ".zip",
]);

// Các file engine/runtime không bao giờ obfuscate/minify.
export const NEVER_PROCESS_FILES = [
  "polyfills.bundle.js",
  "application.js",
  "system.bundle.js",
  "settings.js",
  "main.js",
  "physics.js",
];

export const VERSION_ADAPTER_KEY: Record<EngineVersion, string> = {
  "24x": "cocos/24x.js",
  "34x": "cocos/34x.js",
};
