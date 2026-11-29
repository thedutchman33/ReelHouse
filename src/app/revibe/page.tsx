import type { Metadata } from "next";
import RevibePage from "@/components/revibe/RevibePage";
import "./revibe.css";

// Revibe — the music-app landing page. Its design language (Google Sans Flex,
// Material 3 dark tokens) is deliberately separate from Reelhouse's own theme,
// so the whole surface is scoped under `.rv-page` in ./revibe.css.
export const metadata: Metadata = {
  title: "ReVibe",
  icons: { icon: "/revibe/logo.svg" },
  description:
    "ReVibe — a free music player for Android, iOS, Windows, macOS and Linux. Ad-free playback, synced lyrics, casting and offline listening on every screen.",
};

export default function RevibeRoute() {
  return <RevibePage />;
}
