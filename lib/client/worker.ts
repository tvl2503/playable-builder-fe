import { buildVariantFiles, runExport, type ExportInfo } from "./export";

export interface WorkerRequest {
  /** "export": gộp thành 1 file để tải về; "files": giữ riêng từng file để up Drive. */
  type: "export" | "files";
  htmlUrl: string;
  info: ExportInfo;
  networks: string[];
  email: string;
}

async function run({ type, htmlUrl, info, networks, email }: WorkerRequest): Promise<unknown> {
  const res = await fetch(htmlUrl);
  if (!res.ok) throw new Error(`Không tải được file từ storage (HTTP ${res.status})`);
  const html = await res.text();
  return type === "export" ? runExport(html, info, networks, email) : buildVariantFiles(html, info, networks, email);
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  try {
    self.postMessage({ type: "done", result: await run(e.data) });
  } catch (err) {
    self.postMessage({ type: "error", message: (err as Error).message });
  }
};
// Báo đã nạp xong code; gửi dữ liệu trước lúc này thì message bị mất.
self.postMessage({ type: "ready" });
