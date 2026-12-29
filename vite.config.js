import { defineConfig } from "vite";
import cesium from "vite-plugin-cesium";

export default defineConfig({
  plugins: [cesium()],
  server: {
    port: 5173,
    open: "/earth.html",
  },
  build: {
    rollupOptions: {
      input: {
        index: "./index.html",
        arcade: "./jet_pilot_simulator.html",
        earth: "./earth.html",
        helicopter: "./helicopter.html",
      },
    },
  },
});
