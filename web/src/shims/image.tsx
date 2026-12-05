// ---------------------------------------------------------------------------
// `next/image` → <img>.
//
// The app loads every poster and backdrop as a plain <img> (see the note in
// next.config.mjs: "Poster/backdrop art is loaded as plain <img> in V1 … zero
// server-side image fetching"), so the Next image component is only used in a
// handful of places. This renders the same element the server would have
// rendered, minus the optimizer — which is exactly what the Worker deployment
// needs, since Workers Free has no image optimization service.
// ---------------------------------------------------------------------------
import type { CSSProperties, ImgHTMLAttributes } from "react";

type NextImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  width?: number;
  height?: number;
  fill?: boolean;
  priority?: boolean;
  quality?: number;
  sizes?: string;
  placeholder?: string;
  blurDataURL?: string;
  loader?: unknown;
  unoptimized?: boolean;
};

export default function Image({
  src,
  width,
  height,
  fill,
  priority,
  quality: _quality,
  placeholder: _placeholder,
  blurDataURL: _blurDataURL,
  loader: _loader,
  unoptimized: _unoptimized,
  sizes,
  style,
  alt,
  ...rest
}: NextImageProps) {
  const fillStyle: CSSProperties | undefined = fill
    ? { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }
    : undefined;

  return (
    <img
      src={src}
      alt={alt ?? ""}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      sizes={sizes}
      loading={priority ? "eager" : "lazy"}
      decoding={priority ? "sync" : "async"}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      fetchPriority={priority ? ("high" as any) : undefined}
      style={{ ...fillStyle, ...style }}
      {...rest}
    />
  );
}
