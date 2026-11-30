import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@shared": fileURLToPath(new URL("../functions/src/shared", import.meta.url)) } },
  server: { port: 5180, strictPort: true, fs: { allow: [".."] } },
  test: { include: ["src/**/*.test.ts"] },
});
