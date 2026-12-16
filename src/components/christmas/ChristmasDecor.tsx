"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useSettings } from "@/lib/preferences";

// Christmas decor ported from 7reels.cc: snow cap on the nav bar, Santa hat on
// the logo, hanging lights under the nav bar, falling snow on a full-page
// canvas, and the footer snow scene. ChristmasGate decides when these mount.

function isHandheld(): boolean {
  if (typeof window === "undefined") return false;
  const min = Math.min(window.innerWidth, window.innerHeight);
  if (min < 768) return true;
  if (min >= 1400) return false;
  const ua = navigator.userAgent || "";
  const touch = (navigator.maxTouchPoints || 0) > 0;
  let coarse = false;
  try {
    coarse = window.matchMedia("(pointer: coarse)").matches;
  } catch {
    coarse = false;
  }
  const ios = /iPad|iPhone|iPod/.test(ua);
  return ios || (touch && coarse);
}

function prefersReducedMotionNow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotionNow);
  useEffect(() => {
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    } catch {
      return;
    }
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

function useHandheld(): boolean {
  const [handheld, setHandheld] = useState(isHandheld);
  useEffect(() => {
    const update = () => setHandheld(isHandheld());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return handheld;
}

/** Twinkle allowed: not a handheld screen, not reduced motion, not reduced effects. */
function useChristmasMotion(): boolean {
  const { reduceEffects } = useSettings();
  const reduced = usePrefersReducedMotion();
  const handheld = useHandheld();
  return !handheld && !reduced && !reduceEffects;
}

function useDomId(suffix: string): string {
  return useId().replace(/:/g, "") + suffix;
}

// ---------------------------------------------------------------------------
// 1. Nav snow cap
// ---------------------------------------------------------------------------

// Phone snow cap: a low, evenly spaced drift that spans the bar and tapers
// inside its rounded corners at any phone width. Small rounded humps, a flat
// underside and three short drips — no large lumps.
const MOBILE_CAP_HEIGHT = 24;
const MOBILE_CAP_BASE = 14;

function buildMobileSnowPath(width: number): string {
  const margin = 10;
  const humps = Math.max(3, Math.min(6, Math.round(width / 74)));
  const step = (width - margin * 2) / humps;
  const valleyY = 8.6;
  const taperY = 12.6;
  let d = `M${margin} ${taperY}`;
  for (let i = 0; i < humps; i++) {
    const x0 = margin + step * i;
    const x1 = x0 + step;
    const leftY =
      i === 0 ? taperY : valleyY + ((i * 7) % 3) * 0.3;
    const rightY =
      i === humps - 1
        ? taperY
        : valleyY + (((i + 1) * 7) % 3) * 0.3;
    const ctrlY = 1.5 + ((i * 5) % 3) * 0.45;
    d += ` C${x0 + step * 0.3} ${ctrlY} ${x1 - step * 0.3} ${ctrlY} ${x1} ${rightY}`;
  }
  d += ` L${width - margin} ${MOBILE_CAP_BASE}`;
  d += ` Q${width - margin - 5} ${MOBILE_CAP_BASE + 1.1} ${
    width - margin - 12
  } ${MOBILE_CAP_BASE + 0.6}`;
  d += ` L${margin + 12} ${MOBILE_CAP_BASE + 0.6}`;
  d += ` Q${margin + 4} ${MOBILE_CAP_BASE + 0.9} ${margin} ${taperY} Z`;
  return d;
}

export function NavSnowCap({ mobile = false }: { mobile?: boolean }) {
  const id = useDomId("sc");
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width))
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let d = "";
  let dots: number[] = [];
  let drips: { x: number; len: number }[] = [];
  if (width > 0) {
    if (mobile) {
      d = buildMobileSnowPath(width);
      dots = [width * 0.3, width * 0.68];
      drips = [
        { x: width * 0.2, len: 4 },
        { x: width * 0.5, len: 6 },
        { x: width * 0.8, len: 4 },
      ];
    } else {
      const points: [number, number][] = [];
      let seed = 7;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let x = 12; x <= width - 16 + 4; x += 22) {
        const extra = rand() > 0.72 ? 2.5 + rand() * 2 : 0;
        points.push([x, 7.5 - rand() * 3 - extra]);
      }
      if (points.length > 0) {
        d = `M6 14.5 Q7 10 ${points[0][0]} ${points[0][1]}`;
        for (let i = 1; i < points.length; i++) {
          const [x0, y0] = points[i - 1];
          const [x1, y1] = points[i];
          d += ` Q${(x0 + x1) / 2} ${Math.min(y0, y1) - 3.5} ${x1} ${y1}`;
        }
        d += ` Q${width - 16 + 9} 10 ${width - 16 + 10} 14.5`;
        d += ` Q${width - 16} 17 ${width - 16 - 14} 16.4 L30 16.4 Q16 17 6 14.5 Z`;
      }
      dots = [0.18, 0.41, 0.63, 0.86].map((p) => width * p);
      drips = [22, 30, width - 34, width - 25].map((x, i) => ({
        x,
        len: i % 2 ? 8 : 13,
      }));
    }
  }

  const capHeight = mobile ? MOBILE_CAP_HEIGHT : 30;
  const dripStart = mobile ? MOBILE_CAP_BASE + 0.5 : 16;
  const dripHalf = mobile ? 1.3 : 2.6;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`pointer-events-none absolute z-[2] ${
        mobile
          ? "inset-x-0 -top-[9px] h-[24px] md:hidden"
          : "inset-x-0 -top-[13px] h-[30px] max-md:hidden"
      }`}
    >
      {width > 0 && d && (
        <svg
          width={width}
          height={capHeight}
          className="absolute inset-0 overflow-visible"
        >
          <defs>
            <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset=".7" stopColor="#eef4fb" />
              <stop offset="1" stopColor="#c9d7e8" />
            </linearGradient>
            <linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="rgba(235,245,255,.95)" />
              <stop offset="1" stopColor="rgba(200,225,255,.15)" />
            </linearGradient>
          </defs>
          <path d={d} fill={`url(#${id}s)`} />
          {dots.map((cx, i) => (
            <circle
              key={i}
              cx={cx}
              cy={mobile ? 5.8 : 7}
              r={mobile ? 0.9 : 1}
              fill="#ffffff"
              opacity={0.9}
            />
          ))}
          {drips.map(({ x, len }, i) => (
            <path
              key={i}
              d={`M${x - dripHalf} ${dripStart} L${x + dripHalf} ${dripStart} L${x} ${
                dripStart + len
              } Z`}
              fill={`url(#${id}i)`}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

export function NavSnowCaps() {
  return (
    <>
      <NavSnowCap mobile />
      <NavSnowCap />
    </>
  );
}

// ---------------------------------------------------------------------------
// 2. Santa hat for the navbar logo
// ---------------------------------------------------------------------------

export function ChristmasSantaHat() {
  const id = useDomId("hat");
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -left-[6px] -top-[8px] z-[12] h-[20px] w-[23px] -rotate-[20deg] min-[380px]:-left-[7px] min-[380px]:-top-[10px] min-[380px]:h-[23px] min-[380px]:w-[26px] sm:-left-[8px] sm:-top-[12px] sm:h-[28px] sm:w-[32px]"
    >
      <svg
        viewBox="0 0 38 34"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff4a4a" />
            <stop offset="1" stopColor="#b3121b" />
          </linearGradient>
        </defs>
        <path
          d="M4 26 C8 14 16 4 27 3 C31 3 34 6 33 10 C30 8 27 9 26 13 C25 18 28 23 30 26 Z"
          fill={`url(#${id}r)`}
        />
        <rect x="1" y="23" width="32" height="9" rx="4.5" fill="#f4f7fb" />
        <circle cx="33" cy="11" r="4.6" fill="#ffffff" />
      </svg>
    </span>
  );
}

// ---------------------------------------------------------------------------
// 3. Hanging lights under the nav bar
// ---------------------------------------------------------------------------

const LIGHT_COLOURS = [
  "#ff3b3b",
  "#ffd23f",
  "#2ee07a",
  "#3fa9ff",
  "#ff7ad9",
] as const;

function Bulb({ colour }: { colour: string }) {
  return (
    <g>
      <rect x={-2.2} y={-1} width={4.4} height={5} rx={1} fill="#1d3b22" />
      <path
        d="M-3.6 4 C-5 8 -4.4 13 0 16.5 C4.4 13 5 8 3.6 4 Z"
        fill={colour}
      />
      <ellipse
        cx={-1.3}
        cy={8.5}
        rx={0.9}
        ry={2.6}
        fill="rgba(255,255,255,.55)"
      />
    </g>
  );
}

export function ChristmasLights({
  barRef,
}: {
  barRef: RefObject<HTMLElement | null>;
}) {
  const uid = useDomId("xl");
  const motion = useChristmasMotion();
  const [box, setBox] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => {
      if (bar.getClientRects().length === 0) return;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const next = {
        left: Math.round(rect.left),
        top: Math.round(rect.bottom),
        width: Math.round(rect.width),
      };
      setBox((prev) =>
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width
          ? prev
          : next
      );
    };
    measure();
    const timer = window.setTimeout(measure, 300);
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    ro.observe(document.documentElement);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [barRef]);

  const width = box?.width ?? 0;
  const swags = width > 900 ? 8 : width > 560 ? 6 : 3;
  const seg = (width - 52) / swags;
  const perSwag = width > 0 && width < 560 ? 3 : 5;
  let path = "M26 2";
  const bulbs: { x: number; y: number; c: number }[] = [];

  if (width > 0) {
    for (let s = 0; s < swags; s++) {
      const t = 26 + seg * s;
      const n = t + seg;
      const mid = (t + n) / 2;
      path += ` Q${mid} 26 ${n} 2`;
      for (let i = 1; i <= perSwag; i++) {
        const a = i / (perSwag + 1);
        bulbs.push({
          x: (1 - a) * (1 - a) * t + 2 * (1 - a) * a * mid + a * a * n,
          y: (1 - a) * (1 - a) * 2 + 2 * (1 - a) * a * 26 + a * a * 2,
          c: (s * perSwag + i) % LIGHT_COLOURS.length,
        });
      }
    }
  }

  if (!box || width <= 0 || typeof document === "undefined") return null;

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[45]"
      style={{
        left: box.left,
        top: box.top - 3,
        width: box.width,
        height: 60,
      }}
    >
      <svg
        width={width}
        height={60}
        className="absolute left-0 top-0 overflow-visible"
      >
        <defs>
          {LIGHT_COLOURS.map((colour, i) => (
            <radialGradient key={colour} id={`${uid}g${i}`}>
              <stop offset="0" stopColor={colour} stopOpacity={0.55} />
              <stop offset="1" stopColor={colour} stopOpacity={0} />
            </radialGradient>
          ))}
        </defs>
        {bulbs.map((b, i) => (
          <circle
            key={i}
            cx={b.x}
            cy={b.y + 10}
            r={9}
            fill={`url(#${uid}g${b.c})`}
            opacity={0.6}
          />
        ))}
      </svg>

      {motion &&
        [0, 1, 2].map((layer) => (
          <svg
            key={layer}
            width={width}
            height={60}
            className="cx-twinkle absolute left-0 top-0 overflow-visible"
            style={{ animationDelay: `${-layer * 0.9}s` }}
          >
            {bulbs.map((b, i) =>
              i % 3 === layer ? (
                <circle
                  key={i}
                  cx={b.x}
                  cy={b.y + 10}
                  r={14}
                  fill={`url(#${uid}g${b.c})`}
                />
              ) : null
            )}
          </svg>
        ))}

      <svg width={width} height={60} className="relative overflow-visible">
        <path d={path} stroke="#16301b" strokeWidth={1.6} fill="none" />
        {bulbs.map((b, i) => (
          <g
            key={i}
            transform={`translate(${b.x} ${b.y}) rotate(${((i * 37) % 24) - 12})`}
          >
            <Bulb colour={LIGHT_COLOURS[b.c]} />
          </g>
        ))}
      </svg>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// 4. Falling snow canvas
// ---------------------------------------------------------------------------

type Flake = {
  x: number;
  y: number;
  r: number;
  v: number;
  sway: number;
  ph: number;
  o: number;
};

export function ChristmasSnowfall() {
  const { reduceEffects } = useSettings();
  const reducedMotion = usePrefersReducedMotion();
  const reduced = reducedMotion || reduceEffects;
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (reduced) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const handheld = isHandheld();
    const dpr = Math.min(window.devicePixelRatio || 1, handheld ? 1 : 1.5);

    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 32;
    const sctx = sprite.getContext("2d");
    if (!sctx) return;
    const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 32);

    let w = 0;
    let h = 0;
    const flakes: Flake[] = [];
    const makeFlake = (y?: number): Flake => {
      const t = Math.random();
      return {
        x: Math.random() * w,
        y: y ?? Math.random() * h,
        r: 1.2 + t * 2.8,
        v: 18 + t * 52,
        sway: 6 + Math.random() * 18,
        ph: Math.random() * Math.PI * 2,
        o: 0.35 + t * 0.55,
      };
    };

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.min(
        handheld ? 45 : 140,
        Math.round((w * h) / (handheld ? 16000 : 11000))
      );
      while (flakes.length < target) flakes.push(makeFlake());
      flakes.length = target;
    };
    resize();

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frameMs = handheld ? 1000 / 30 : 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      acc += now - last;
      last = now;
      if (acc < frameMs) return;
      acc = 0;
      ctx.clearRect(0, 0, w, h);
      const time = now / 1000;
      for (const f of flakes) {
        f.y += f.v * dt;
        if (f.y > h + 6) Object.assign(f, makeFlake(-6));
        const x = f.x + Math.sin(time * 0.6 + f.ph) * f.sway;
        ctx.globalAlpha = f.o;
        const size = f.r * 2.6;
        ctx.drawImage(sprite, x - size / 2, f.y - size / 2, size, size);
      }
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(draw);
    };
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else start();
    };

    start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[35]"
    />,
    document.body
  );
}

// ---------------------------------------------------------------------------
// 5. Footer snow scene + top atmosphere
// ---------------------------------------------------------------------------

function Pine({
  h,
  snow = true,
  fill = "#0f2a1c",
}: {
  h: number;
  snow?: boolean;
  fill?: string;
}) {
  const r = h * 0.62;
  return (
    <svg
      viewBox={`0 0 ${r} ${h}`}
      width={r}
      height={h}
      className="block overflow-visible"
    >
      <rect
        x={r / 2 - h * 0.035}
        y={h * 0.86}
        width={h * 0.07}
        height={h * 0.14}
        fill="#3a2414"
      />
      {[0, 1, 2].map((i) => {
        const a = h * (0.02 + i * 0.25);
        const o = h * (0.42 + i * 0.22);
        const s = r * (0.26 + i * 0.12);
        return (
          <g key={i}>
            <path
              d={`M${r / 2} ${a} L${r / 2 + s} ${o} L${r / 2 - s} ${o} Z`}
              fill={fill}
            />
            {snow && (
              <path
                d={`M${r / 2} ${a} L${r / 2 + s * 0.55} ${
                  a + (o - a) * 0.55
                } Q${r / 2 + s * 0.3} ${a + (o - a) * 0.48} ${
                  r / 2 + s * 0.12
                } ${a + (o - a) * 0.6} Q${r / 2} ${
                  a + (o - a) * 0.5
                } ${r / 2 - s * 0.14} ${a + (o - a) * 0.6} Q${
                  r / 2 - s * 0.32
                } ${a + (o - a) * 0.47} ${r / 2 - s * 0.55} ${
                  a + (o - a) * 0.55
                } Z`}
                fill="#eaf2fb"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

const TREE_LIGHTS: [number, number, string][] = [
  [0.5, 0.2, "#ffd23f"],
  [0.4, 0.34, "#ff3b3b"],
  [0.62, 0.38, "#3fa9ff"],
  [0.32, 0.55, "#2ee07a"],
  [0.55, 0.52, "#ffd23f"],
  [0.7, 0.62, "#ff3b3b"],
  [0.25, 0.72, "#ff7ad9"],
  [0.45, 0.7, "#3fa9ff"],
  [0.62, 0.8, "#ffd23f"],
  [0.36, 0.84, "#ff3b3b"],
];

function SceneTree({ h, motion }: { h: number; motion: boolean }) {
  const w = h * 0.66;
  return (
    <div className="relative" style={{ width: w, height: h }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width={w}
        height={h}
        className="absolute inset-0 overflow-visible"
      >
        <rect
          x={w / 2 - 4}
          y={h * 0.88}
          width={8}
          height={h * 0.12}
          fill="#4a2c16"
        />
        <path
          d={`M${w / 2} ${h * 0.08} L${w * 0.82} ${h * 0.45} L${w * 0.66} ${
            h * 0.45
          } L${w * 0.94} ${h * 0.9} L${w * 0.06} ${h * 0.9} L${w * 0.34} ${
            h * 0.45
          } L${w * 0.18} ${h * 0.45} Z`}
          fill="#14532d"
        />
        <path
          d={`M${w * 0.3} ${h * 0.3} Q${w * 0.5} ${h * 0.4} ${w * 0.72} ${
            h * 0.33
          } M${w * 0.22} ${h * 0.62} Q${w * 0.5} ${h * 0.74} ${w * 0.8} ${
            h * 0.62
          }`}
          stroke="#e8c76a"
          strokeWidth={1.4}
          fill="none"
          opacity={0.8}
        />
        {TREE_LIGHTS.map(([tx, ty, fill], i) => (
          <circle
            key={i}
            cx={w * tx}
            cy={h * ty}
            r={2.2}
            fill={fill}
          />
        ))}
        <path
          d={`M${w / 2} 0 L${w / 2 + 2.6} ${h * 0.055} L${w / 2 + 8} ${
            h * 0.06
          } L${w / 2 + 3.8} ${h * 0.095} L${w / 2 + 5.4} ${
            h * 0.15
          } L${w / 2} ${h * 0.118} L${w / 2 - 5.4} ${h * 0.15} L${
            w / 2 - 3.8
          } ${h * 0.095} L${w / 2 - 8} ${h * 0.06} L${w / 2 - 2.6} ${
            h * 0.055
          } Z`}
          fill="#ffd76a"
        />
      </svg>
      <span
        className={`absolute left-1/2 top-[-14px] h-[34px] w-[34px] -translate-x-1/2 rounded-full ${
          motion ? "cx-twinkle" : ""
        }`}
        style={{
          background:
            "radial-gradient(circle, rgba(255,215,106,.55), transparent 65%)",
        }}
      />
    </div>
  );
}

function Gift({
  w,
  h,
  box,
  ribbon,
}: {
  w: number;
  h: number;
  box: string;
  ribbon: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${w} ${h + 8}`}
      width={w}
      height={h + 8}
      className="block overflow-visible"
    >
      <rect x={0} y={8} width={w} height={h} rx={2} fill={box} />
      <rect x={-2} y={6} width={w + 4} height={7} rx={2} fill={box} />
      <rect x={w / 2 - 3} y={6} width={6} height={h + 2} fill={ribbon} />
      <path
        d={`M${w / 2} 7 C${w / 2 - 10} -3 ${w / 2 - 14} 5 ${w / 2} 7 C${
          w / 2 + 14
        } 5 ${w / 2 + 10} -3 ${w / 2} 7`}
        stroke={ribbon}
        strokeWidth={2.6}
        fill="none"
      />
    </svg>
  );
}

function Snowman({ tip }: { tip: boolean }) {
  return (
    <svg
      viewBox="0 0 60 86"
      width={60}
      height={86}
      className="block overflow-visible"
    >
      <circle cx={30} cy={66} r={19} fill="#f3f7fc" />
      <circle cx={30} cy={38} r={14} fill="#f7fafd" />
      <circle cx={30} cy={60} r={1.8} fill="#22262e" />
      <circle cx={30} cy={68} r={1.8} fill="#22262e" />
      <path
        d="M18 46 Q30 52 42 46 L42 50 Q30 56 18 50 Z"
        fill="#c81e2b"
      />
      <path d="M38 48 L44 60 L40 61 L35 50 Z" fill="#a8151f" />
      <circle cx={25} cy={35} r={1.6} fill="#22262e" />
      <circle cx={35} cy={35} r={1.6} fill="#22262e" />
      <path d="M30 39 L40 41 L30 42 Z" fill="#f08a24" />
      <path
        d="M17 58 L4 48 M44 58 L56 46"
        stroke="#5a3a20"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <g
        style={{
          transformOrigin: "30px 26px",
          transform: tip ? "rotate(-24deg) translate(-3px, -6px)" : "none",
          transition: "transform .35s ease",
        }}
      >
        <rect x={18} y={24} width={24} height={4} rx={1} fill="#16181d" />
        <rect
          x={22}
          y={10}
          width={16}
          height={15}
          rx={1.5}
          fill="#16181d"
        />
        <rect x={22} y={20} width={16} height={3} fill="#c81e2b" />
      </g>
    </svg>
  );
}

const SCENE_SNOW = "#e9f1fa";

const GIFTS: {
  left: string;
  w: number;
  h: number;
  box: string;
  ribbon: string;
  mobile: boolean;
  stack?: number;
}[] = [
  {
    left: "62%",
    w: 30,
    h: 22,
    box: "#c81e2b",
    ribbon: "#ffd76a",
    mobile: true,
  },
  {
    left: "calc(62% + 32px)",
    w: 22,
    h: 16,
    box: "#1f7a46",
    ribbon: "#f4f7fb",
    mobile: true,
  },
  {
    left: "calc(62% + 14px)",
    w: 20,
    h: 14,
    box: "#2f6fd6",
    ribbon: "#ffd76a",
    mobile: false,
    stack: 22,
  },
];

export function ChristmasFooterScene() {
  const motion = useChristmasMotion();
  const { reduceEffects } = useSettings();
  const reducedMotion = usePrefersReducedMotion();
  const reduced = reduceEffects || reducedMotion;
  const [hops, setHops] = useState<Record<number, number>>({});
  const [tip, setTip] = useState(false);

  const hop = (index: number) => {
    if (reduced || hops[index]) return;
    setHops((prev) => ({ ...prev, [index]: Date.now() }));
    window.setTimeout(() => {
      setHops((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });
    }, 900);
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative z-20 h-[100px] w-full"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 50% 100% at 50% 100%, rgba(255,214,140,.10), transparent 70%)",
        }}
      />
      <svg
        viewBox="0 0 1000 24"
        preserveAspectRatio="none"
        className="absolute inset-x-4 bottom-[-6px] h-[24px] w-[calc(100%-2rem)]"
      >
        <path
          d="M0 24 Q40 8 120 12 T300 10 T520 13 T760 9 T1000 14 L1000 24 Z"
          fill={SCENE_SNOW}
          opacity={0.92}
        />
      </svg>

      <div className="absolute bottom-[4px] left-[4%] hidden md:block">
        <Pine h={84} />
      </div>
      <div className="absolute bottom-[4px] left-[9%] hidden md:block">
        <Pine h={60} />
      </div>
      <div className="absolute bottom-[4px] left-[18%]">
        <SceneTree h={92} motion={motion} />
      </div>
      <div
        className="pointer-events-auto absolute bottom-[2px] left-[38%] hidden sm:block"
        onMouseEnter={() => setTip(true)}
        onMouseLeave={() => setTip(false)}
        onClick={() => setTip((v) => !v)}
      >
        <Snowman tip={tip} />
      </div>

      {GIFTS.map((gift, index) => (
        <div
          key={index}
          className={`pointer-events-auto absolute ${
            gift.mobile ? "" : "hidden md:block"
          } ${hops[index] ? "cx-hop" : ""}`}
          style={{
            left: gift.left,
            bottom: 4 + (gift.stack ?? 0),
          }}
          onMouseEnter={() => hop(index)}
          onClick={() => hop(index)}
        >
          {hops[index] && (
            <span className="cx-burst absolute left-1/2 top-0 h-[44px] w-[44px] -translate-x-1/2 -translate-y-1/2 rounded-full" />
          )}
          <Gift
            w={gift.w}
            h={gift.h}
            box={gift.box}
            ribbon={gift.ribbon}
          />
        </div>
      ))}

      <div className="absolute bottom-[4px] right-[12%] hidden md:block">
        <Pine h={70} />
      </div>
      <div className="absolute bottom-[4px] right-[6%]">
        <Pine h={92} />
      </div>
      <div className="absolute bottom-[4px] right-[2%] hidden md:block">
        <Pine h={54} />
      </div>
    </div>
  );
}

export function ChristmasFooterAtmosphere() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-24"
      style={{
        background:
          "linear-gradient(to bottom, rgba(220,234,255,.10), transparent)",
      }}
    />
  );
}
