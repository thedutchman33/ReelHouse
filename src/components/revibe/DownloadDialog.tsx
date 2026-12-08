"use client";

import { useEffect, useRef, useState } from "react";
import { PLATFORMS, platformById, type PlatformId } from "@/components/revibe/platforms";
import {
  findAsset,
  formatBytes,
  loadLatestRelease,
  REVIBE_LATEST_RELEASE_URL,
  REVIBE_RELEASES_URL,
  type RevibeRelease,
} from "@/components/revibe/releases";

// Platform download dialog. Android and Windows resolve to the newest .apk /
// .exe asset in the latest GitHub release, read directly in the browser (see
// ./releases.ts), so a freshly published release becomes the download target
// without a rebuild or a server round trip. Other platforms stay in their
// "not published" state until builds exist.
export default function DownloadDialog({
  open,
  platformId,
  onSelect,
  onClose,
}: {
  open: boolean;
  platformId: PlatformId;
  onSelect: (id: PlatformId) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const platform = platformById(platformId);
  const [release, setRelease] = useState<RevibeRelease | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Refresh whenever the dialog opens. ./releases keeps one shared request per
  // minute and serves the last good release when a refresh fails, so reopening
  // is cheap and an error never outlives the tab that hit it.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    setLoading(true);
    setFailed(false);

    loadLatestRelease()
      .then((data) => {
        if (cancelled) return;
        setRelease(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const asset = release ? findAsset(release.assets, platform.patterns) : null;
  const assetSize = asset ? formatBytes(asset.size) : "";
  const canPublish = platform.patterns.length > 0;

  const status = loading
    ? "Checking the latest release…"
    : failed
      ? "Couldn’t reach GitHub right now. Browse the release files directly or reopen this window to try again."
      : !release
        ? "Checking the latest release…"
        : asset
          ? `${release.label} · ${asset.name}${assetSize ? ` · ${assetSize}` : ""}`
          : canPublish
            ? "We couldn’t find a matching build in the latest release. Check all release files on GitHub instead."
            : "This build isn’t published yet. Check back soon.";

  return (
    <dialog
      ref={ref}
      className="site-dialog download-dialog"
      aria-labelledby="rv-download-title"
      onClose={() => {
        if (open) onClose();
      }}
    >
      <div className="download-dialog__header">
        <h2 id="rv-download-title">Download ReVibe</h2>
        <form method="dialog">
          <button className="icon-button" type="submit" aria-label="Close dialog">
            <span className="material-symbols-rounded" aria-hidden="true">
              close
            </span>
          </button>
        </form>
      </div>

      <div className="download-dialog__platforms" role="group" aria-label="Platform">
        {PLATFORMS.map((entry) => {
          const selected = entry.id === platform.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(entry.id)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={entry.icon} alt="" />
              <span>
                <strong>{entry.name}</strong>
                <small>{entry.format}</small>
              </span>
              {selected && (
                <span className="material-symbols-rounded" aria-hidden="true">
                  check
                </span>
              )}
            </button>
          );
        })}
      </div>

      <section className="download-dialog__selection">
        <header>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={platform.icon} alt="" />
          <div>
            <strong>
              {platform.name} · {platform.format}
            </strong>
            <span>{platform.requirement}</span>
          </div>
        </header>

        <div className="download-dialog__install">
          <div>
            <h3>Install</h3>
            <ol>
              {platform.install.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          <div>
            <h3>Download</h3>
            <p className="download-dialog__status" role="status" aria-atomic="true">
              {status}
            </p>
            <div className="download-dialog__download-actions">
              {asset ? (
                <>
                  <a
                    href={asset.url}
                    className="btn btn-filled"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="material-symbols-rounded" aria-hidden="true">
                      download
                    </span>
                    Download for {platform.name}
                  </a>
                  <a
                    href={REVIBE_RELEASES_URL}
                    className="btn btn-tonal"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    All builds
                  </a>
                </>
              ) : canPublish ? (
                <a
                  href={REVIBE_LATEST_RELEASE_URL}
                  className="btn btn-outlined"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="material-symbols-rounded" aria-hidden="true">
                    open_in_new
                  </span>
                  Browse releases
                </a>
              ) : (
                <span
                  className="btn btn-filled"
                  aria-disabled="true"
                  style={{ opacity: 0.55, cursor: "not-allowed" }}
                >
                  <span className="material-symbols-rounded" aria-hidden="true">
                    download
                  </span>
                  Coming soon
                </span>
              )}
            </div>
          </div>
        </div>

        <form method="dialog" className="download-dialog__footer">
          <button type="submit" className="btn btn-outlined">
            Close
          </button>
        </form>
      </section>
    </dialog>
  );
}
