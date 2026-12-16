import BrowseView from "@/components/browse/BrowseView";
import type { BrowseType } from "@/lib/browse";
import { featuredProviders } from "@/lib/provider-logos";
import { getWatchProviders, type WatchProvider } from "@/lib/tmdb";

/**
 * Next.js server wrapper for the browse shell.
 *
 * BrowseView itself stays synchronous so the SPA never suspends a route on
 * mount. Only the server-rendered Next pages need the TMDB provider directory
 * fetched before first paint.
 */
export default async function BrowseServerView(props: {
  type: BrowseType;
  title: string;
  subtitle: string;
  providers?: WatchProvider[];
}) {
  const providers =
    props.providers ?? featuredProviders(await getWatchProviders("US"));
  return <BrowseView {...props} providers={providers} />;
}
