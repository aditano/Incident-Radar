import { defineConfig } from "vite";

export default defineConfig({
  base: "/Incident-Radar/",
  build: {
    outDir: "dist",
    sourcemap: true,
    assetsDir: "assets",
  },
  server: {
    port: 5173,
    host: true,
  },
});
