import { resolve } from "node:path";
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

/**
 * Three builds land in the same dist/:
 *
 *   --mode pages       popup + history (ES modules, Svelte, code-split)
 *   --mode content     content.js      (IIFE — content scripts can't be modules)
 *   --mode background  background.js   (IIFE, for the same reason under MV3/Gecko)
 *
 * `pages` runs first and owns emptying dist/ plus copying src/public (the
 * manifest and icon); the other two append to it.
 */
export default defineConfig(({ mode }) => {
  if (mode === "content" || mode === "background") {
    return {
      publicDir: false,
      build: {
        outDir: resolve(import.meta.dirname, "dist"),
        emptyOutDir: false,
        target: "firefox115",
        lib: {
          entry: resolve(import.meta.dirname, `src/${mode}/index.js`),
          formats: ["iife"],
          name: "twitterBuddy",
          fileName: () => `${mode}.js`,
        },
      },
    };
  }

  return {
    root: resolve(import.meta.dirname, "src"),
    publicDir: resolve(import.meta.dirname, "src/public"),
    // configFile is explicit because vite's root is src/, not the repo root.
    plugins: [svelte({ configFile: resolve(import.meta.dirname, "svelte.config.js") })],
    build: {
      outDir: resolve(import.meta.dirname, "dist"),
      // In watch mode all three builds run concurrently, so nobody may wipe
      // dist/ out from under the others.
      emptyOutDir: !process.argv.includes("--watch"),
      target: "firefox115",
      rollupOptions: {
        input: {
          popup: resolve(import.meta.dirname, "src/popup/index.html"),
          history: resolve(import.meta.dirname, "src/history/index.html"),
        },
      },
    },
  };
});
