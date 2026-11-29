// Real Revibe captures for the showcase. Each variant/view maps to one
// optimized screenshot in /public/revibe/previews. The iOS phone frame reuses
// the mobile captures because that is the only phone set supplied.

export type PreviewVariant = "desktop" | "android" | "ios";
export type PreviewView = "home" | "library" | "player";

const DESKTOP_CAPTURES: Record<PreviewView, string> = {
  home: "/revibe/previews/desktop-home.webp",
  library: "/revibe/previews/desktop-library.webp",
  player: "/revibe/previews/desktop-player.webp",
};

const MOBILE_CAPTURES: Record<PreviewView, string> = {
  home: "/revibe/previews/mobile-home.webp",
  library: "/revibe/previews/mobile-library.webp",
  player: "/revibe/previews/mobile-player.webp",
};

export default function PreviewScreen({
  variant,
  view,
}: {
  variant: PreviewVariant;
  view: PreviewView;
}) {
  const src =
    variant === "desktop" ? DESKTOP_CAPTURES[view] : MOBILE_CAPTURES[view];

  return (
    <div className={`screen screen--${variant}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="screen__capture"
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}
