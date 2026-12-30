// Dữ liệu GET /builds/:id/export-info trả về — khớp BuildsService.exportInfo ở playable-builder.
export type PlaygroundConfig = Record<string, Record<string, unknown>>;

export interface AssetFieldKey {
  group: string;
  prop: string;
  kind: string;
}

export interface VariantPayload {
  name: string;
  config: PlaygroundConfig;
  media: Record<string, { url: string; mimeType: string }>;
}
