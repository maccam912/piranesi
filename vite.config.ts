import { defineConfig } from "vite";

export default defineConfig({
  // Relative base so the build works at any GitHub Pages subpath.
  base: "./",
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 4096,
  },
});
