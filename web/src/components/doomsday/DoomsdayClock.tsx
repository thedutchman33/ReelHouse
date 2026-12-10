// ---------------------------------------------------------------------------
// Shared Doomsday countdown: the floating promo on the home page and the
// /doomsday hero render the same clock, target and typography from here.
//
// Targets local midnight on 17 December ("12:00 am"), with total days and no
// months column: days : hours : minutes : seconds. Public Sans is self-hosted
// (web/src/fonts.css); digits are Light 300 with a footless 1, labels Bold 700.
// ---------------------------------------------------------------------------
import { useEffect, useState } from "react";

export const DOOMSDAY_TARGET = new Date(2026, 11, 17, 0, 0, 0).getTime();
const pad = (value: number) => String(value).padStart(2, "0");

export type DoomsdayUnit = { label: string; value: number };

// Re-arm on each wall-clock second so the digits flip with the clock instead of
// drifting with the mount time (same approach as the cricket countdown).
function useSecondTick(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number;
    const tick = () => {
      setNow(Date.now());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}

export function useDoomsdayCountdown(): {
  units: DoomsdayUnit[];
  remaining: number;
  spoken: string;
} {
  const now = useSecondTick();
  const remaining = Math.max(0, Math.floor((DOOMSDAY_TARGET - now) / 1000));
  const units: DoomsdayUnit[] = [
    { label: "Days", value: Math.floor(remaining / 86_400) },
    { label: "Hours", value: Math.floor((remaining % 86_400) / 3_600) },
    { label: "Minutes", value: Math.floor((remaining % 3_600) / 60) },
    { label: "Seconds", value: remaining % 60 },
  ];
  const parts = units.map(({ label, value }) => `${value} ${label.toLowerCase()}`);
  const spoken =
    remaining === 0
      ? "Doomsday has arrived"
      : `Doomsday begins in ${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return { units, remaining, spoken };
}

export function DoomsdayClock({
  units,
  spoken,
  variant = "card",
}: {
  units: DoomsdayUnit[];
  spoken: string;
  variant?: "card" | "hero";
}) {
  const hero = variant === "hero";
  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={spoken}
      className="rh-doomsday-font flex items-start justify-center"
    >
      {units.map(({ label, value }, index) => (
        <div key={label} className="flex items-start">
          <div className="flex flex-col items-center">
            <span
              className={
                hero
                  ? "text-[max(14px,4.85cqw)] font-[350] leading-none tracking-[0.055em] text-white"
                  : "text-[clamp(24px,6.2vw,32px)] font-light leading-none tracking-[0.08em] text-white"
              }
            >
              {/* Fixed slots: proportional figures make 1 narrower than 8, so
                  a free-running pair shifts the whole centred row each tick.
                  Tabular figures would stabilise it but give the 1 a base
                  foot; fixed-width boxes keep the footless 1 and the row still. */}
              {pad(value)
                .split("")
                .map((digit, digitIndex) => (
                  <span
                    key={digitIndex}
                    className="inline-block w-[0.64em] text-center"
                  >
                    {digit}
                  </span>
                ))}
            </span>
            <span
              className={
                hero
                  ? "mt-[max(2px,0.55cqw)] text-[max(6px,0.72cqw)] font-bold uppercase tracking-[0.19em] text-white"
                  : "mt-1.5 text-[7px] font-bold uppercase tracking-[0.14em] text-white sm:text-[8px]"
              }
            >
              {label}
            </span>
          </div>
          {index < units.length - 1 && (
            <span
              aria-hidden="true"
              className={
                hero
                  ? "mx-[0.2em] text-[max(12px,3.9cqw)] font-light leading-none text-white/90"
                  : "mx-[0.28em] text-[clamp(20px,5.4vw,28px)] font-light leading-none text-white/90"
              }
            >
              :
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function DoomsdayTitle({
  variant = "card",
  className = "",
}: {
  variant?: "card" | "hero";
  className?: string;
}) {
  return (
    <p
      className={`rh-doomsday-font font-bold uppercase leading-none text-white ${
        variant === "hero"
          ? "text-[max(10px,2.2cqw)] tracking-[0.045em] drop-shadow-[0_4px_22px_rgba(0,0,0,0.85)]"
          : "text-[clamp(11px,2.2vw,15px)] tracking-[0.04em] drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]"
      } ${className}`}
    >
      Doomsday is coming
    </p>
  );
}
