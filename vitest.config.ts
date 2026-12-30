import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    include: ["tests/**/*.test.ts"],
    exclude: ["node_modules", "dist", ".taketurn"],
    coverage: {
      provider: "v8",
      include: ["src/rules/**/*.ts", "src/data/**/*.ts", "src/sound/**/*.ts"],
      exclude: ["src/taketurn-*.js", "src/draw/**", "src/screens/**", "src/main.ts"],
      thresholds: {
        "src/rules/**/*.ts": {
          lines: 80,
        },
      },
    },
  },
});
