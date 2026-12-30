import type { WorkerRequest } from "./worker";

/** Mỗi việc 1 worker mới, xong thì huỷ để trả lại RAM. */
export function runWorker<T>(req: WorkerRequest): Promise<T> {
  const worker = new Worker(new URL("./worker.ts", import.meta.url));
  // Đóng/tải lại tab giữa chừng là mất kết quả -> hỏi trước.
  const warn = (e: BeforeUnloadEvent) => e.preventDefault();
  window.addEventListener("beforeunload", warn);
  return new Promise<T>((resolve, reject) => {
    worker.onmessage = (e) => {
      if (e.data.type === "ready") worker.postMessage(req);
      else if (e.data.type === "error") reject(new Error(e.data.message));
      else resolve(e.data.result as T);
    };
    worker.onerror = (e) => reject(new Error(e.message || "Xử lý trên trình duyệt bị lỗi (có thể do thiếu RAM)"));
  }).finally(() => {
    window.removeEventListener("beforeunload", warn);
    worker.terminate();
  });
}
