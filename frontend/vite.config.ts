import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5173,
    // Les événements inotify ne traversent pas un montage Docker depuis Windows :
    // sans scrutation, Vite garde en cache les modules et ignore les fichiers modifiés.
    watch: { usePolling: true, interval: 300 },
    proxy: {
      "/api": {
        target: "http://backend:8000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://backend:8000",
        ws: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/setupTests.ts",
    // Interaction tests (dialogs, clicks) exceed the 5 s default on a busy PC or the Pi.
    testTimeout: 15_000,
    globals: true,
  },
});
