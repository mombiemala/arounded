import type { MetadataRoute } from "next";
import { getCountyStats } from "@/lib/counties";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://arounded.heykamala.com").replace(/\/$/, "");

// Refresh the generated county entries hourly.
export const revalidate = 3600;

// Public, indexable routes. Account/auth/API/admin pages are intentionally
// excluded (also disallowed in robots.ts). /near and /compare are the
// address-entry tools; the rest are standing content.
const ROUTES: Array<{ path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }> = [
  { path: "/", priority: 1.0, changeFrequency: "daily" },
  { path: "/near", priority: 0.9, changeFrequency: "weekly" },
  { path: "/map", priority: 0.8, changeFrequency: "daily" },
  { path: "/data-centers", priority: 0.8, changeFrequency: "weekly" },
  { path: "/data-centers/biggest", priority: 0.6, changeFrequency: "weekly" },
  { path: "/decisions", priority: 0.8, changeFrequency: "daily" },
  { path: "/changes", priority: 0.7, changeFrequency: "daily" },
  { path: "/compare", priority: 0.6, changeFrequency: "weekly" },
  { path: "/methodology", priority: 0.5, changeFrequency: "monthly" },
  { path: "/about", priority: 0.5, changeFrequency: "monthly" },
  { path: "/report", priority: 0.4, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const base: MetadataRoute.Sitemap = ROUTES.map((r) => ({
    url: `${SITE_URL}${r.path}`,
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));

  // Per-county landing pages for every county with data centers.
  const counties = await getCountyStats();
  const countyEntries: MetadataRoute.Sitemap = counties
    .filter((c) => c.total > 0)
    .map((c) => ({
      url: `${SITE_URL}/data-centers/${c.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));

  return [...base, ...countyEntries];
}
