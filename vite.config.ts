import { defineConfig } from "vite";

// GitHub Pages serves this project beneath the repository name, not from `/`.
export default defineConfig({
  base: "./",
});
