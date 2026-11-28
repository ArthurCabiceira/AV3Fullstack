import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/recharts/")) return "charts";
          if (
            id.includes("/node_modules/victory-vendor/") ||
            id.includes("/node_modules/recharts-scale/") ||
            id.includes("/node_modules/react-smooth/") ||
            id.includes("/node_modules/decimal.js-light/") ||
            /\/node_modules\/d3-[^/]+\//.test(id)
          ) {
            return "chart-vendor";
          }
          if (id.includes("/node_modules/leaflet/") || id.includes("/node_modules/react-leaflet/")) {
            return "maps";
          }
        },
      },
    },
  },
});
