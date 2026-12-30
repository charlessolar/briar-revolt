import { defineConfig } from "vite";

export default defineConfig({
  server: {
    hmr: false,
    port: 5173,
    strictPort: true,
  },
  build: {
    target: "es2022",
    outDir: "dist",
  },
});
