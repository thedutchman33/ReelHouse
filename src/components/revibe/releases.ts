import type { PlatformId } from "@/components/revibe/platforms";

// Shared release metadata for the Revibe landing page.
//
// The download dialog reads the newest GitHub release through
// /api/revibe/releases instead of hardcoding a versioned asset name, so a new
// release automatically becomes the download target. Only Android (.apk) and
// Windows (.exe) builds are published today.

export const REVIBE_RELEASES_URL =
  "https://github.com/thedutchman33/revibe/releases";
export const REVIBE_LATEST_RELEASE_URL = `${REVIBE_RELEASES_URL}/latest`;

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface RevibeRelease {
  tag: string | null;
  publishedAt: string | null;
  android: ReleaseAsset | null;
  windows: ReleaseAsset | null;
}

export function assetForRelease(
  release: RevibeRelease | null,
  platform: PlatformId,
): ReleaseAsset | null {
  if (!release) return null;
  if (platform === "android") return release.android;
  if (platform === "windows") return release.windows;
  return null;
}
