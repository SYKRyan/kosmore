import manifest from "../public/manifest.json" with { type: "json" };
import { build } from "vite";
import { resolve } from "node:path";
const watch = process.argv.includes("--watch");
const examplePolicyMode = process.env.KOSMORE_EXAMPLE_POLICY_MODE ?? "first-use";
if (!["always", "first-use"].includes(examplePolicyMode))
  throw new Error("KOSMORE_EXAMPLE_POLICY_MODE must be always or first-use.");
const common = {
  define: { __KOSMORE_EXAMPLE_POLICY_MODE__: JSON.stringify(examplePolicyMode) },
  configFile: false,
  base: "./",
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "chrome120",
    sourcemap: true,
    ...(watch ? { watch: {} } : {}),
  },
};
await build({
  ...common,
  build: {
    ...common.build,
    emptyOutDir: true,
    lib: {
      entry: resolve("src/content/index.ts"),
      name: "KosMore",
      formats: ["iife"],
      fileName: () => "content.js",
    },
  },
});
await build({
  ...common,
  build: {
    ...common.build,
    lib: {
      // Page-world relay for market responses (see src/page-hook.ts).
      entry: resolve("src/page-hook.ts"),
      name: "KosMorePageRelay",
      formats: ["iife"],
      fileName: () => "page-hook.js",
    },
  },
});
await build({
  ...common,
  build: {
    ...common.build,
    lib: {
      entry: resolve("src/background.ts"),
      formats: ["es"],
      fileName: () => manifest.background.service_worker,
    },
  },
});
await build({
  ...common,
  build: {
    ...common.build,
    lib: {
      entry: resolve("src/collection-entry.ts"),
      name: "KosMoreCollection",
      formats: ["iife"],
      fileName: () => "collection.js",
    },
  },
});
await build({
  ...common,
  publicDir: "public",
  build: {
    ...common.build,
    rollupOptions: { input: [resolve("options.html"), resolve("tooltip.html")] },
  },
});
