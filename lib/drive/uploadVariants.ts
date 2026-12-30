import { buildDriveFolderStructure, upsertFileToDrive } from "./driveUpload";

export interface DriveVariant {
  id: string;
  name: string;
}

export interface DriveProgress {
  variantIndex: number;
  variantTotal: number;
  variantName: string;
  /** null = đang tạo file cho biến thể, chưa upload. */
  file: { current: number; total: number } | null;
}

/**
 * Thư mục như tool cũ: game -> năm -> "Tháng m" -> "ddmm - idea" -> tên biến thể.
 * Làm lần lượt từng biến thể để chỉ giữ file của 1 biến thể trong RAM.
 */
export async function uploadVariantsToDrive(p: {
  token: string;
  gameFolderId: string;
  idea: string;
  variants: DriveVariant[];
  buildFiles: (variantId: string) => Promise<{ fileName: string; kind: "html" | "zip"; content: string | Uint8Array }[]>;
  onProgress: (progress: DriveProgress) => void;
  date?: Date;
}): Promise<void> {
  const date = p.date ?? new Date();
  for (const [variantIndex, variant] of p.variants.entries()) {
    const step = { variantIndex, variantTotal: p.variants.length, variantName: variant.name };
    p.onProgress({ ...step, file: null });
    const files = await p.buildFiles(variant.id);
    const folderId = await buildDriveFolderStructure(p.token, p.gameFolderId, p.idea, variant.name, date);
    for (const [index, f] of files.entries()) {
      p.onProgress({ ...step, file: { current: index, total: files.length } });
      const blob = new Blob([f.content as BlobPart], { type: f.kind === "html" ? "text/html" : "application/zip" });
      await upsertFileToDrive(p.token, f.fileName, blob, folderId);
    }
  }
}
