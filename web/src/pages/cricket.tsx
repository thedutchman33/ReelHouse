// Route-scoped stylesheet.
//
// Importing it here (not in main.tsx) makes Vite emit cricket.css as its own
// chunk: /cricket loads it, every other route does not. The page component
// itself stays in the shared sections chunk.
import "@/app/cricket/cricket.css";

export { CricketPage } from "./sections";
