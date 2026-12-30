"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, Checkbox, Dialog, Input, ProgressBar, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/common";
import { DriveIcon, ExternalLinkIcon, UploadCloudIcon } from "@/components/icons";
import { LUNA_NETWORKS } from "@/constants/luna";
import { api, buildVariantExportFiles, type ApiVariant } from "@/lib/api";
import { swrKeys } from "@/lib/api/swr-keys";
import { loginWithGoogleDrive } from "@/lib/auth/firebase";
import { extractFolderId } from "@/lib/drive/driveUpload";
import { uploadVariantsToDrive, type DriveProgress } from "@/lib/drive/uploadVariants";
import { useT } from "@/lib/i18n/useT";

/** Bộ network up Drive như tool cũ; ironsource của pipeline này tên là "ironsource2025". */
const DRIVE_NETWORKS = LUNA_NETWORKS.map((n) => (n === "ironsource" ? "ironsource2025" : n));

interface Props {
  token: string;
  buildId: string;
  buildName: string;
  packageName: string | null;
  variants: ApiVariant[];
  networks: string[];
  onClose: () => void;
}

/** Component được mount mỗi lần mở popup nên state luôn bắt đầu từ tên concept và chọn tất cả. */
export function DriveUploadDialog({ token, buildId, buildName, packageName, variants, networks, onClose }: Props) {
  const t = useT("buildDetail");
  const [idea, setIdea] = useState(buildName);
  const [variantIds, setVariantIds] = useState(() => variants.map((v) => v.id));
  const [selectedNetworks, setSelectedNetworks] = useState(() => networks.filter((n) => DRIVE_NETWORKS.includes(n)));
  const [progress, setProgress] = useState<DriveProgress | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Link Drive nằm ở All Games (catalog), không có trong dữ liệu game.
  const { data: catalog } = useSWR(swrKeys.gameCatalog(), () => api.listGameCatalog(token));
  const driveUrl = catalog?.find((g) => g.packageName === packageName)?.driveUrl ?? null;
  const folderId = driveUrl ? extractFolderId(driveUrl) : null;
  const allSelected = variants.length > 0 && variantIds.length === variants.length;

  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const handleUpload = async () => {
    const name = idea.trim();
    if (!folderId || !name) return;
    const chosen = variants.filter((v) => variantIds.includes(v.id));
    // Trùng tên thì chung 1 thư mục phương án và file ghi đè lên nhau.
    const names = chosen.map((v) => v.name.replace(/\s+/g, "").toLowerCase());
    if (new Set(names).size !== names.length) {
      setError(t("driveDuplicateNames"));
      return;
    }
    setUploading(true);
    setError(null);
    setDone(false);
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    try {
      // Popup Google phải mở ngay trong lượt bấm nút, trước mọi await khác.
      const driveToken = await loginWithGoogleDrive();
      if (!driveToken) throw new Error(t("driveNoAccess"));
      await uploadVariantsToDrive({
        token: driveToken,
        gameFolderId: folderId,
        idea: name,
        variants: chosen,
        buildFiles: (variantId) => buildVariantExportFiles(token, buildId, variantId, selectedNetworks, name),
        onProgress: setProgress,
      });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      window.removeEventListener("beforeunload", warn);
      setUploading(false);
      setProgress(null);
    }
  };

  const percent = progress
    ? ((progress.variantIndex + (progress.file ? progress.file.current / progress.file.total : 0)) / progress.variantTotal) * 100
    : 0;

  return (
    <Dialog open onOpenChange={(open) => !open && !uploading && onClose()} title={t("driveTitle")} size="lg">
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-zinc-700 dark:text-zinc-300">{t("driveIdea")}</span>
          <Input value={idea} onChange={(e) => setIdea(e.target.value)} disabled={uploading} />
        </label>

        <div className="max-h-[35vh] overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={allSelected}
                      disabled={uploading}
                      onChange={() => setVariantIds(allSelected ? [] : variants.map((v) => v.id))}
                    />
                    {t("driveVariantColumn", { selected: variantIds.length, total: variants.length })}
                  </label>
                </TableHead>
                <TableHead>{t("colCreator")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {variants.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="px-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={variantIds.includes(v.id)}
                        disabled={uploading}
                        onChange={() => setVariantIds((prev) => toggle(prev, v.id))}
                      />
                      {v.name}
                    </label>
                  </TableCell>
                  <TableCell className="px-3 text-xs text-zinc-500">{v.createdBy.name || v.createdBy.email}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-zinc-500">{t("adNetwork")}</span>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {networks.map((n) => (
              <label key={n} className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <Checkbox
                  className="h-3.5 w-3.5"
                  checked={selectedNetworks.includes(n)}
                  disabled={uploading}
                  onChange={() => setSelectedNetworks((prev) => toggle(prev, n))}
                />
                {n}
              </label>
            ))}
          </div>
        </div>

        {folderId ? (
          <a href={driveUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-primary">
            <DriveIcon className="h-3.5 w-3.5" />
            {t("driveOpenFolder")}
            <ExternalLinkIcon className="h-3 w-3" />
          </a>
        ) : catalog && (
          <p className="text-xs font-medium text-amber-600 dark:text-amber-400">{t("driveNoFolder")}</p>
        )}

        {progress && (
          <div className="flex flex-col gap-1.5">
            <ProgressBar value={percent} />
            <p className="text-xs tabular-nums text-zinc-500">
              {progress.variantName} ({progress.variantIndex + 1}/{progress.variantTotal}) —{" "}
              {progress.file ? t("driveUploadingFile", { current: progress.file.current + 1, total: progress.file.total }) : t("driveBuilding")}
            </p>
          </div>
        )}
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        {done && <p className="text-sm text-emerald-600 dark:text-emerald-400">{t("driveDone")}</p>}

        <Button
          type="button"
          onClick={handleUpload}
          loading={uploading}
          disabled={!folderId || !idea.trim() || variantIds.length === 0 || selectedNetworks.length === 0}
          className="self-start"
        >
          <UploadCloudIcon className="h-4 w-4" />
          {t("driveUpload")}
        </Button>
      </div>
    </Dialog>
  );
}
