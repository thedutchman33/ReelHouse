// Revibe platform metadata.
//
// Download URLs are not stored here: the dialog reads the newest GitHub release
// (in the browser, see ./releases.ts) and picks the asset whose file name
// matches one of `patterns`, in order. An empty list means the platform has no
// published build yet, so the dialog stays in its "coming soon" state.
// `icon` points at the platform marks in /public/icons.

export type PlatformId = "android" | "ios" | "linux" | "macos" | "windows";

export interface RevibePlatform {
  id: PlatformId;
  name: string;
  requirement: string;
  /** Short format label shown in the download dialog. */
  format: string;
  icon: string;
  install: string[];
  /**
   * File-name patterns for this platform's asset, most specific first. The
   * first pattern that matches any asset in the latest release wins, so a new
   * release is picked up without touching this file.
   */
  patterns: RegExp[];
}

export const PLATFORMS: RevibePlatform[] = [
  {
    id: "android",
    name: "Android",
    requirement: "Android 7 and newer",
    format: "APK",
    icon: "/icons/android.svg",
    install: [
      "Download the APK file.",
      "If Android asks, allow installs from your browser or file manager.",
      "Tap the APK and follow the prompts to install.",
    ],
    patterns: [/\.apk$/i],
  },
  {
    id: "ios",
    name: "iOS",
    requirement: "iOS 17 and newer",
    format: "IPA",
    icon: "/icons/apple.svg",
    install: [
      "Open the build link on your iPhone or iPad.",
      "Confirm the install when iOS prompts you.",
      "Open ReVibe and sign in to sync your library.",
    ],
    patterns: [],
  },
  {
    id: "linux",
    name: "Linux",
    requirement: "Most modern distributions",
    format: "AppImage",
    icon: "/icons/linux.svg",
    install: [
      "Download the AppImage or Flatpak package.",
      "Make the AppImage executable, or install the Flatpak.",
      "Launch ReVibe from your app menu.",
    ],
    patterns: [],
  },
  {
    id: "macos",
    name: "macOS",
    requirement: "macOS 15 and newer · Apple silicon and Intel",
    format: "DMG",
    icon: "/icons/macos.svg",
    install: [
      "Download the DMG for Apple silicon or Intel.",
      "Drag ReVibe into your Applications folder.",
      "Open ReVibe from Applications.",
    ],
    patterns: [],
  },
  {
    id: "windows",
    name: "Windows",
    requirement: "Windows 10 and newer",
    format: "Installer (.exe)",
    icon: "/icons/windows.svg",
    install: [
      "Download the Windows installer.",
      "Run the .exe and follow the setup prompts.",
      "Launch ReVibe from the Start menu.",
    ],
    patterns: [/setup\.exe$/i, /\.exe$/i],
  },
];

export function platformById(id: PlatformId): RevibePlatform {
  const platform = PLATFORMS.find((entry) => entry.id === id);
  if (!platform) throw new Error(`Unknown Revibe platform: ${id}`);
  return platform;
}
