"use client";

import { useEffect } from "react";
import { useSettings } from "@/lib/preferences";
import { initInstallPrompt } from "@/lib/pwa";

/**
 * Publishes the two display preferences as attributes on <html>.
 *
 * globals.css reads them for the reduced-effects mode; having them on the root
 * means a stylesheet rule can reach every fixed/blurred surface without each
 * component subscribing to the settings store. Renders nothing.
 */
export default function DisplaySettings() {
  const { quality, reduceEffects } = useSettings();

  // Captures the browser's `beforeinstallprompt` before it can fire.
  useEffect(() => {
    initInstallPrompt();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.rhQuality = quality;
    root.dataset.rhEffects = reduceEffects ? "reduced" : "full";
  }, [quality, reduceEffects]);

  return null;
}
