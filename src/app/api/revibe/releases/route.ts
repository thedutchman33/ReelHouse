import { NextResponse } from "next/server";
import {
  REVIBE_RELEASES_URL,
  type ReleaseAsset,
  type RevibeRelease,
} from "@/components/revibe/releases";

// Latest Revibe desktop/mobile builds, resolved from GitHub at request time and
// cached briefly. This keeps the landing page pointing at the newest .apk/.exe
// without a redeploy.
export const revalidate = 600;

interface GithubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubRelease {
  tag_name?: string;
  published_at?: string;
  assets?: GithubAsset[];
}

function toAsset(asset: GithubAsset | undefined): ReleaseAsset | null {
  if (!asset) return null;
  return {
    name: asset.name,
    url: asset.browser_download_url,
    size: asset.size,
  };
}

function findAsset(assets: GithubAsset[], extension: string) {
  return assets.find((asset) =>
    asset.name.toLowerCase().endsWith(extension),
  );
}

const fallback: RevibeRelease = {
  tag: null,
  publishedAt: null,
  android: null,
  windows: null,
};

export async function GET() {
  try {
    const response = await fetch(
      "https://api.github.com/repos/thedutchman33/revibe/releases/latest",
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "reelhouse-revibe",
        },
        next: { revalidate },
      },
    );

    if (!response.ok) throw new Error(`GitHub responded ${response.status}`);

    const release = (await response.json()) as GithubRelease;
    const assets = Array.isArray(release.assets) ? release.assets : [];

    const payload: RevibeRelease = {
      tag: release.tag_name ?? null,
      publishedAt: release.published_at ?? null,
      android: toAsset(findAsset(assets, ".apk")),
      windows: toAsset(findAsset(assets, ".exe")),
    };

    return NextResponse.json(
      { ...payload, releasesUrl: REVIBE_RELEASES_URL },
      {
        headers: {
          "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600",
        },
      },
    );
  } catch {
    // A GitHub outage (or rate limit) must not break the page: the dialog falls
    // back to a link to the releases page.
    return NextResponse.json(
      { ...fallback, releasesUrl: REVIBE_RELEASES_URL },
      {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
        },
      },
    );
  }
}
