import type { Config } from "tailwindcss";
import base from "../tailwind.config";

// Same design tokens, same theme extension, same custom utilities — only the
// content globs differ, because the SPA's pages live in web/src while every
// reusable component still lives in ../src/components.
const config: Config = {
  ...base,
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx}",
    "../src/components/**/*.{ts,tsx}",
    "../src/types/**/*.ts",
  ],
};

export default config;
