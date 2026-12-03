import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const shim = (file: string) => fileURLToPath(new URL(`./src/shims/${file}`, import.meta.url));

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react()],
  resolve: {
    alias: {
      "next/image": shim("image.tsx"),
      "next/link": shim("link.tsx"),
      "next/dynamic": shim("dynamic.tsx"),
      "@/lib/analytics": shim("analytics.ts"),
      "@/lib/site": shim("site.ts"),
    },
  },
});
