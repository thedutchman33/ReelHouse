// ---------------------------------------------------------------------------
// Small routes: not-found, the static content pages, and the account forms.
//
// The four content pages (FAQ, terms, legal, DMCA) are pure JSX with no server
// data, so the SPA renders the *original page modules* directly. That is the
// strongest possible guarantee of visual parity: it is the same component, not a
// copy of it.
// ---------------------------------------------------------------------------
import { lazy, Suspense } from "react";
import { Link } from "../router";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";

const PAGES: Record<string, React.LazyExoticComponent<React.ComponentType>> = {
  faq: lazy(() => import("@/app/faq/page")),
  terms: lazy(() => import("@/app/terms/page")),
  legal: lazy(() => import("@/app/legal/page")),
  dmca: lazy(() => import("@/app/dmca/page")),
};

export function NotFoundView() {
  return (
    <div className="red-accent container-rh flex min-h-[60vh] flex-col justify-center py-24">
      <p className="eyebrow">404</p>
      <h1 className="mt-2 font-display text-5xl uppercase tracking-wide text-white sm:text-6xl">
        This page slipped the reel
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
        The title or page you were looking for is not here. It may have been
        removed, or the link may be out of date.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/" className="btn-primary">
          Back to home
        </Link>
        <Link href="/movies" className="btn-ghost">
          Browse movies
        </Link>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  return <NotFoundView />;
}

export function StaticPage({ slug }: { slug: string }) {
  if (slug === "forgot-password") return <ForgotPasswordForm />;
  if (slug === "reset-password") return <ResetPasswordForm />;

  const Page = PAGES[slug];
  if (!Page) return <NotFoundView />;
  return (
    <Suspense fallback={<div className="container-rh py-24" />}>
      <Page />
    </Suspense>
  );
}

export function AuthPage({ mode }: { mode: string }) {
  // /login is the stable sign-in URL. The real UI is the account dialog on the
  // home page, exactly as next.config.mjs redirects /login there.
  if (typeof window !== "undefined") {
    const target = mode === "signup" ? "/?auth=signup" : "/?auth=login";
    if (window.location.pathname !== "/") window.location.replace(target);
  }
  return null;
}
