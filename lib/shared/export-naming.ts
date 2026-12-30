import { getChannelShortName } from "../pipeline/constants";

/** Xoá khoảng trắng và ký tự không hợp lệ trong tên file (Windows + Unix). */
export function sanitizeExportNamePart(value: string): string {
  return value.replace(/\s+/g, "").replace(/[\\/:*?"<>|]/g, "");
}

const two = (n: number) => String(n).padStart(2, "0");

/** {shortName game}_inhouse_{shortName channel}_{tên concept}_{tên biến thể}_{email trước @}{ddmmyy} */
export function buildExportFileName(p: {
  buildName: string;
  gameShortName: string;
  variantName: string;
  email: string;
  channelName: string;
  extension: string;
}): string {
  const now = new Date();
  const date = `${two(now.getDate())}${two(now.getMonth() + 1)}${two(now.getFullYear() % 100)}`;
  const base = [
    p.gameShortName,
    "inhouse",
    getChannelShortName(p.channelName),
    p.buildName,
    p.variantName,
    `${p.email.split("@")[0] || "user"}${date}`,
  ].join("_");
  return `${sanitizeExportNamePart(base)}.${p.extension}`;
}

/** Tên zip gộp: "{ddmm} - {tên concept}.zip". */
export function bundleFileName(buildName: string): string {
  const now = new Date();
  return `${two(now.getDate())}${two(now.getMonth() + 1)} - ${sanitizeExportNamePart(buildName)}.zip`;
}
