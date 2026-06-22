import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { difyDevProxy } from "./vite-dev-proxy";

export default defineConfig({
  plugins: [react(), difyDevProxy()],
  server: {
    port: 5173,
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
