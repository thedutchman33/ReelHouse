"use client";

import { Suspense, lazy, useEffect, useState } from "react";
import type { ReactNode, RefObject } from "react";

// Seasonal Christmas decor gate — same window as 7reels.cc: December 1 to
// January 2 by the visitor's local clock. The check resolves after mount so
// server HTML and the first client render agree, and the decor chunk loads
// only while the season is active.

export function christmasInSeason(date = new Date()): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 2);
}

export function useChristmasActive(): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    setActive(christmasInSeason());
  }, []);
  return active;
}

const loadDecor = () => import("./ChristmasDecor");
const NavSnowCaps = lazy(() =>
  loadDecor().then((m) => ({ default: m.NavSnowCaps }))
);
const ChristmasLights = lazy(() =>
  loadDecor().then((m) => ({ default: m.ChristmasLights }))
);
const ChristmasSantaHat = lazy(() =>
  loadDecor().then((m) => ({ default: m.ChristmasSantaHat }))
);
const ChristmasSnowfall = lazy(() =>
  loadDecor().then((m) => ({ default: m.ChristmasSnowfall }))
);
const ChristmasFooterScene = lazy(() =>
  loadDecor().then((m) => ({ default: m.ChristmasFooterScene }))
);
const ChristmasFooterAtmosphere = lazy(() =>
  loadDecor().then((m) => ({ default: m.ChristmasFooterAtmosphere }))
);

function Seasonal({ children }: { children: ReactNode }) {
  const active = useChristmasActive();
  if (!active) return null;
  return <Suspense fallback={null}>{children}</Suspense>;
}

export function ChristmasNavSnowGate() {
  return (
    <Seasonal>
      <NavSnowCaps />
    </Seasonal>
  );
}

export function ChristmasLightsGate({
  barRef,
}: {
  barRef: RefObject<HTMLElement | null>;
}) {
  return (
    <Seasonal>
      <ChristmasLights barRef={barRef} />
    </Seasonal>
  );
}

export function ChristmasSantaHatGate() {
  return (
    <Seasonal>
      <ChristmasSantaHat />
    </Seasonal>
  );
}

export function ChristmasSnowfallGate() {
  return (
    <Seasonal>
      <ChristmasSnowfall />
    </Seasonal>
  );
}

export function ChristmasFooterSceneGate() {
  return (
    <Seasonal>
      <ChristmasFooterScene />
    </Seasonal>
  );
}

export function ChristmasFooterAtmosphereGate() {
  return (
    <Seasonal>
      <ChristmasFooterAtmosphere />
    </Seasonal>
  );
}
