// Hệ file trong bộ nhớ, thay cho `fs`/`path` của Node để pipeline chạy được trên trình duyệt.
const files = new Map<string, Uint8Array>();
const dirs = new Set<string>(["/"]);

export const path = {
  join(...parts: string[]): string {
    const out: string[] = [];
    for (const seg of parts.join("/").split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") out.pop();
      else out.push(seg);
    }
    return "/" + out.join("/");
  },
  dirname(p: string): string {
    return p.slice(0, p.lastIndexOf("/")) || "/";
  },
  extname(p: string): string {
    const base = p.slice(p.lastIndexOf("/") + 1);
    const dot = base.lastIndexOf(".");
    return dot > 0 ? base.slice(dot) : "";
  },
};

export function resetFs(): void {
  files.clear();
  dirs.clear();
  dirs.add("/");
}

export function addFile(filePath: string, content: Uint8Array): void {
  const full = path.join(filePath);
  files.set(full, content);
  for (let d = path.dirname(full); !dirs.has(d); d = path.dirname(d)) dirs.add(d);
}

export function existsSync(p: string): boolean {
  const full = path.join(p);
  return files.has(full) || dirs.has(full);
}

export function readBytes(p: string): Uint8Array {
  const hit = files.get(path.join(p));
  if (!hit) throw new Error(`Không tìm thấy file: ${p}`);
  return hit;
}

export function readdirSync(p: string): string[] {
  const prefix = path.join(p) === "/" ? "/" : path.join(p) + "/";
  const names = new Set<string>();
  for (const key of [...files.keys(), ...dirs]) {
    if (key.startsWith(prefix) && key.length > prefix.length) names.add(key.slice(prefix.length).split("/")[0]);
  }
  // Cùng thứ tự với readdir trên NTFS (không phân biệt hoa thường).
  return [...names].sort((a, b) => (a.toUpperCase() < b.toUpperCase() ? -1 : 1));
}

export function isDirectory(p: string): boolean {
  return dirs.has(path.join(p));
}
