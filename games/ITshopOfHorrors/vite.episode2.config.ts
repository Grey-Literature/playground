import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Episode 2 only. `npm run build` stays on vite.config.ts and Episode 1.
export default defineConfig({
  root: path.resolve(__dirname, "episode2"),
  cacheDir: path.resolve(__dirname, "node_modules/.vite-ep2"),
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "episode2/src"),
    },
  },
  server: { port: 5174, strictPort: false },
  build: {
    outDir: path.resolve(__dirname, "episode2/dist"),
    emptyOutDir: true,
  },
});
