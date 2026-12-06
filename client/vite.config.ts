import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.HERMES_WEB_SERVER ?? "http://127.0.0.1:3000",
        changeOrigin: false
      }
    }
  },
  test: { environment: "node" },
  build: {
    sourcemap: false,
    target: "es2022"
  }
});
