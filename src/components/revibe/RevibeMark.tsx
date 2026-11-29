import type { SVGProps } from "react";

// Revibe's app mark: five rounded equalizer bars, longest in the centre.
//
// Drawn in one colour so the caller decides how it sits — white in the navbar
// and on the emerald app tile, ink wherever a solid mark is needed. The
// geometry mirrors the supplied app icon: short, tall, tallest, tall, short,
// evenly spaced with fully rounded ends.
export function RevibeMark({
  size = 24,
  className = "",
  ...rest
}: { size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, "ref">) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      <rect x="2.35" y="9" width="2.7" height="6" rx="1.35" />
      <rect x="6.5" y="6.2" width="2.7" height="11.6" rx="1.35" />
      <rect x="10.65" y="4.2" width="2.7" height="15.6" rx="1.35" />
      <rect x="14.8" y="6.2" width="2.7" height="11.6" rx="1.35" />
      <rect x="18.95" y="9" width="2.7" height="6" rx="1.35" />
    </svg>
  );
}
