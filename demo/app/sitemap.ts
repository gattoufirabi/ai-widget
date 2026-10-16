import type { MetadataRoute } from "next";

// The assistant's crawler reads this to discover pages (backend/app/rag/crawl_site.py).
const baseUrl = process.env.SITE_URL ?? "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/services", "/about", "/contact"].map((path) => ({
    url: `${baseUrl}${path === "/" ? "" : path}`,
    changeFrequency: "monthly",
    priority: path === "/" ? 1 : 0.8
  }));
}
