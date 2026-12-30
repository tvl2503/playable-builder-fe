import mimeTypes from "mime-types";
import { path, readBytes, readdirSync, isDirectory } from "./vfs";
import { toBase64 } from "./bytes";

export function readText(filePath: string): string {
  // ignoreBOM: giữ nguyên BOM như fs.readFileSync(p, "utf-8") của Node.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(readBytes(filePath));
}

export function readDataUri(filePath: string): string {
  return "data:" + mimeTypes.lookup(filePath) + ";base64," + toBase64(readBytes(filePath));
}

function walkFiles(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (isDirectory(full)) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

/** Quét toàn bộ file trong inputDir trừ những đuôi trong excludeExts. */
export function collectResourceFiles(inputDir: string, excludeExts: Set<string>): string[] {
  return walkFiles(inputDir, []).filter((f) => !excludeExts.has(path.extname(f)));
}

export function kb(bytes: number): string {
  return (bytes / 1024).toFixed(0) + " kb";
}

export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1) + min);
}
