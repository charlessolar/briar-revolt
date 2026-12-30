import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    target: "es2022",
    outDir: "dist-single",
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
  },
});
