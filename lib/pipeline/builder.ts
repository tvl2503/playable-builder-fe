// Phần export của playable-builder/src/pipeline/builder.ts, chạy trên trình duyệt: single-html -> file từng network.
// Build single-html lúc upload vẫn nằm ở backend.
import { computeSharedScripts, assembleChannel } from "./channelOutput";
import { prepareContextFromSingleHtml } from "./rawBundle";
import { CHANNELS } from "./constants";
import { resetFs } from "./vfs";
import { ChannelConfig, PlaygroundAssetKey } from "./types";

export interface Artifact {
  channelName: string;
  kind: "html" | "zip";
  content: string | Uint8Array;
}

function channelArtifactKey(channel: ChannelConfig): string {
  const parts = [channel.configName || channel.name];
  if (channel.htmlName) parts.push(channel.htmlName);
  if (channel.zipName) parts.push(channel.zipName);
  return parts.join("_");
}

export async function buildNetworksFromHtml(
  html: string,
  networks: string[],
  storeUrls: { androidUrl: string | null; iosUrl: string | null } = { androidUrl: null, iosUrl: null },
  playgroundAssetKeys: PlaygroundAssetKey[] = [],
): Promise<Artifact[]> {
  resetFs();
  const ctx = await prepareContextFromSingleHtml(html, "", storeUrls, playgroundAssetKeys);
  const shared = computeSharedScripts(ctx);
  const artifacts: Artifact[] = [];
  for (const channel of CHANNELS.filter((c) => c.enable && networks.includes(c.name))) {
    const { content } = await assembleChannel(ctx, channel, shared);
    artifacts.push({ channelName: channelArtifactKey(channel), kind: channel.outZip ? "zip" : "html", content });
  }
  return artifacts;
}
