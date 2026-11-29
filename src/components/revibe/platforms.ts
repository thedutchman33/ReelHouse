// Revibe platform metadata.
//
// Download URLs are not stored here: the dialog resolves the newest GitHub
// release through /api/revibe/releases and picks the .apk / .exe asset. This
// file only describes each platform, its installer and its install steps.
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
  },
];

export function platformById(id: PlatformId): RevibePlatform {
  const platform = PLATFORMS.find((entry) => entry.id === id);
  if (!platform) throw new Error(`Unknown Revibe platform: ${id}`);
  return platform;
}
