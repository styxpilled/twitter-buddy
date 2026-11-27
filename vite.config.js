import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { Resvg } from "@resvg/resvg-js";

/**
 * Three builds per browser land in the same dist/<target>/. The mode is
 * "<build>:<target>", for example "content:chrome".
 *
 *   pages       popup + history (ES modules, Svelte, code-split)
 *   content     content.js      (IIFE — content scripts can't be modules)
 *   background  background.js   (IIFE: a Gecko MV3 background script, or a
 *                                classic Chrome service worker)
 *
 * `pages` runs first and owns emptying the output folder, copying src/public
 * and writing the manifest; the other two append to it.
 */
const TARGETS = {
  firefox: { build: "firefox115", define: {} },
  chrome: { build: "chrome120", define: { browser: "chrome" } },
};

const root = (path) => resolve(import.meta.dirname, path);

export default defineConfig(({ mode }) => {
  const [entry, target = "firefox"] = mode.split(":");
  const { build, define } = TARGETS[target];
  const outDir = root(`dist/${target}`);

  if (entry === "content" || entry === "background") {
    return {
      publicDir: false,
      define,
      build: {
        outDir,
        emptyOutDir: false,
        target: build,
        lib: {
          entry: root(`src/${entry}/index.js`),
          formats: ["iife"],
          name: "twitterBuddy",
          fileName: () => `${entry}.js`,
        },
      },
    };
  }

  return {
    root: root("src"),
    publicDir: root("src/public"),
    define,
    // configFile is explicit because vite's root is src/, not the repo root.
    plugins: [svelte({ configFile: root("svelte.config.js") }), manifest(target)],
    build: {
      outDir,
      // In watch mode all three builds run concurrently, so nobody may wipe
      // the output folder out from under the others.
      emptyOutDir: !process.argv.includes("--watch"),
      target: build,
      rollupOptions: {
        input: {
          popup: root("src/popup/index.html"),
          history: root("src/history/index.html"),
        },
      },
    },
  };
});

/**
 * src/manifest.json is the Firefox manifest; Chrome gets a changed copy. The
 * version comes from package.json.
 */
function manifest(target) {
  const source = root("src/manifest.json");
  return {
    name: "manifest",
    buildStart() {
      this.addWatchFile(source);
      this.addWatchFile(root("package.json"));
    },
    generateBundle() {
      const { manifest_version, name, ...rest } = JSON.parse(readFileSync(source, "utf8"));
      const { version } = JSON.parse(readFileSync(root("package.json"), "utf8"));
      const json = { manifest_version, name, version, ...rest };
      if (target === "chrome") {
        delete json.browser_specific_settings;
        json.background = { service_worker: "background.js" };
        // Chrome does not accept SVG icons.
        const svg = readFileSync(root("src/public/icon.svg"));
        const icons = {};
        for (const size of [16, 32, 48, 128]) {
          icons[size] = `icon-${size}.png`;
          this.emitFile({
            type: "asset",
            fileName: icons[size],
            source: new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng(),
          });
        }
        json.icons = icons;
        json.action.default_icon = icons;
      }
      this.emitFile({ type: "asset", fileName: "manifest.json", source: JSON.stringify(json, null, 2) });
    },
  };
}
