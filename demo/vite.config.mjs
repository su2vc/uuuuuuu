import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { optimizedImages } from "./scripts/optimized-images.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ossImages = JSON.parse(readFileSync(new URL('./oss-images.json', import.meta.url), 'utf8'));
const remoteImages = Object.fromEntries(ossImages.images.map(image => [image.sourcePath, `${ossImages.origin}/${image.objectKey}`]));

// Bundle just the lookup fields with the lazy journal page. The full
// catalog (including licenses) stays public. No manifest round trip on open.
const travelCatalog = {
  name: 'travel-catalog',
  resolveId(id) {
    if (id === 'virtual:travel-catalog') return '\0' + id;
  },
  load(id) {
    if (id !== '\0virtual:travel-catalog') return;
    const path = fileURLToPath(new URL('./public/pages/travel-journal/boundaries/catalog.json', import.meta.url));
    this.addWatchFile(path);
    const { revision, countries } = JSON.parse(readFileSync(path, 'utf8'));
    const entries = Object.entries(countries).map(([key, { name, english, path, children }]) =>
      [key, { name, english, path, children }]);
    return 'export default ' + JSON.stringify({ revision, countries: Object.fromEntries(entries) });
  },
};

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react(), travelCatalog, optimizedImages({ remoteImages })],
});
