import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "static",
  site: "https://audio-extractor.com",
  trailingSlash: "never",
  integrations: [
    react(),
    sitemap({
      filter: (page) => !page.includes("/api/") && !page.includes("/404"),
      serialize: (item) => {
        const url = item.url;
        if (url === "https://audio-extractor.com" || url === "https://audio-extractor.com/") {
          return { ...item, lastmod: new Date().toISOString().split("T")[0], changefreq: "daily", priority: 1.0 };
        }
        if (url.includes("/batch") || url.includes("/to-mp3")) {
          return { ...item, lastmod: new Date().toISOString().split("T")[0], changefreq: "weekly", priority: 0.9 };
        }
        if (url.includes("/formats")) {
          return { ...item, lastmod: new Date().toISOString().split("T")[0], changefreq: "weekly", priority: 0.8 };
        }
        if (url.includes("/blog/")) {
          return { ...item, lastmod: new Date().toISOString().split("T")[0], changefreq: "monthly", priority: 0.7 };
        }
        return { ...item, lastmod: new Date().toISOString().split("T")[0], changefreq: "monthly", priority: 0.5 };
      },
    }),
  ],
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
