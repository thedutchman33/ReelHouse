"use client";

// ---------------------------------------------------------------------------
// Installed-app helpers.
//
// The install surface is only rendered on phones and tablets, so the desktop
// navigation and settings pages are unchanged. Everything here is a no-op
// without a supporting browser.
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
let started = false;

function emit() {
  listeners.forEach((listener) => listener());
}

/** Called once from the app shell: captures the browser's install event. */
export function initInstallPrompt(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  installed = isStandalone();
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    // iOS Safari's legacy flag.
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getCanInstall(): boolean {
  return deferred !== null && !installed;
}

function getInstalled(): boolean {
  return installed;
}

/** True when the browser has offered an install prompt that we can trigger. */
export function useCanInstall(): boolean {
  return useSyncExternalStore(subscribe, getCanInstall, () => false);
}

export function useIsInstalled(): boolean {
  return useSyncExternalStore(subscribe, getInstalled, () => false);
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferred) return "unavailable";
  const event = deferred;
  deferred = null;
  emit();
  await event.prompt();
  const choice = await event.userChoice;
  return choice.outcome;
}
