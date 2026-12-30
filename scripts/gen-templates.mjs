// Gom thư mục templates/ thành 1 module TS để Web Worker dùng được (không có fs).
import fs from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "../templates");
const out = {};
(function walk(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full);
    else out[path.relative(root, full).replaceAll("\\", "/")] = fs.readFileSync(full, "utf-8");
  }
})(root);
fs.writeFileSync(
  path.join(import.meta.dirname, "../lib/pipeline/templates.generated.ts"),
  "// File sinh tự động bởi scripts/gen-templates.mjs — sửa trong templates/.\n" +
    `export const TEMPLATES: Record<string, string> = ${JSON.stringify(out)};\n`,
);
