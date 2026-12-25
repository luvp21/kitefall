import type { MetadataRoute } from "next";
import { jobs } from "@/content/run";
import { PAGES, SITE } from "@/content/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", ...PAGES.map(({ href }) => href), ...jobs.map(({ id }) => `/showcase/${id}`)].map((path) => ({ url: `${SITE.url}${path}` }));
}
