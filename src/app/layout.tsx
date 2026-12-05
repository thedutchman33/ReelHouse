import type { Metadata, Viewport } from "next";
import { Inter, Bebas_Neue } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/navigation/Navbar";
import Footer from "@/components/common/Footer";
import PageLoader from "@/components/common/PageLoader";
import BootSplash from "@/components/common/BootSplash";
import LibrarySync from "@/components/auth/LibrarySync";
import AuthProvider from "@/components/auth/AuthProvider";
import ResourceHints from "@/components/common/ResourceHints";
import ToastHost from "@/components/common/ToastHost";

// Reference design system: Inter for UI text, Bebas Neue (single weight,
// condensed caps) for hero titles and section headings.
//
// Inter is loaded as Google's variable cut, not the five static weights
// (400/500/600/700/900) this used to pin: the browser was downloading five
// separate woff2 files (measured 172KB across 7 font files on the home page)
// for a face that ships as one ~40KB variable font.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const bebasNeue = Bebas_Neue({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-bebas",
  display: "swap",
});

// metadataBase is only the prefix Next resolves URL-shaped metadata against
// (openGraph/twitter images, alternates.canonical, icons, manifest). It is not
// used for routing. It used to be hardcoded to the project's old AWS Amplify
// deployment, so any RELATIVE metadata URL added later would be advertised under
// the wrong (possibly dead) origin.
//
// Resolve it from configuration instead of a literal: SITE_URL when set (the
// custom domain), else the dev origin. Absolute metadata URLs (every image in
// this app today) never touch it.
function siteOrigin(): string {
  const site = process.env.SITE_URL?.trim();
  if (site) {
    try {
      const url = new URL(site);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Invalid value — fall through to the dev origin.
    }
  }
  return "http://localhost:3000";
}

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: {
    // "{Page} | REELHOUSE" everywhere below the home page; the home page names
    // every section the site now carries.
    default: "REELHOUSE - Movies, TV, Anime, Formula 1, Cricket & Games",
    template: "%s | REELHOUSE",
  },
  description:
    "Reelhouse is a cinematic streaming discovery experience — trending films and series, live Formula 1 and cricket, and a browser games directory. Search, dive into rich detail pages, and build your watchlist.",
  applicationName: "Reelhouse",
  // Square icons only: browsers drop tab icons whose aspect ratio is not 1:1,
  // and legacy clients still ask for /favicon.ico directly.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
      { url: "/favicon.png", type: "image/png", sizes: "256x256" },
    ],
    apple: { url: "/favicon-180.png", sizes: "180x180" },
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "Reelhouse — Movies, TV, Formula 1, Cricket & Games",
    description:
      "Discover, search and track films and series, follow live Formula 1 and cricket, and play browser games — all in one place.",
    siteName: "Reelhouse",
    type: "website",
  },
};

export const viewport: Viewport = {
  // `cover` lets the page paint under the notch/home indicator so
  // env(safe-area-inset-*) reports real values; the fixed navbar and footer
  // pad themselves by the same insets (see globals.css --rh-nav-h).
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111212",
  colorScheme: "dark",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Deliberately NO server-side session read here: cookies() in the root
  // layout would force EVERY route to render dynamically (measured: 13s
  // DOMContentLoaded on a cold region vs 25ms for the reference's CDN-cached
  // HTML). The navbar's AuthStatus resolves the session client-side instead,
  // so every content page below can be statically rendered / ISR-cached.
  return (
    <html lang="en" className={`${inter.variable} ${bebasNeue.variable}`}>
      <body className="flex min-h-screen flex-col font-sans">
        <AuthProvider>
          <BootSplash />
          <PageLoader />
          <ResourceHints />
          <LibrarySync />
          <Navbar />
          <ToastHost />
          {/* The navbar is a fixed floating bar; content clears it via --rh-nav-h
              (see globals.css). Pages that must slide beneath it (home hero,
              watch page) cancel this offset with a matching negative margin. */}
          <main className="flex-1 pt-[var(--rh-nav-h)]">{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
