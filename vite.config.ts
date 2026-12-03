/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "/linux-command/",
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      manifest: {
        name: "Linux コマンド練習",
        short_name: "Linux練習",
        lang: "ja",
        start_url: "/linux-command/",
        display: "standalone",
        background_color: "#f7f8f6",
        theme_color: "#f7f8f6",
        icons: [{ src: "apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
      },
      workbox: { navigateFallback: "index.html", globPatterns: ["**/*.{js,css,html,svg,png}"] },
    }),
  ],
  test: {
    environment: "jsdom",
    execArgv: ["--no-experimental-webstorage"],
  },
});
