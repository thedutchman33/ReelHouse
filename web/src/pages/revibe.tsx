// Route-scoped stylesheet.
//
// revibe.css is the single largest stylesheet in the app and every selector is
// scoped under .rv-page. Loading it from this wrapper keeps it off the home,
// catalog, detail and watch routes entirely.
import "@/app/revibe/revibe.css";

export { RevibeRoute } from "./sections";
