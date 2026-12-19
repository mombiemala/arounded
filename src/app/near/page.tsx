import type { Metadata } from "next";
import NearClient from "./NearClient";

// Parse the scorecard's `a` param — "lat,lng,<url-encoded place name>" — so the
// page can set per-address share metadata. Kept tiny and dependency-free so it
// runs in the server metadata pass.
function parsePlace(a: string | undefined): { name: string; lat: string; lng: string } | null {
  if (!a) return null;
  const parts = a.split(",");
  const lat = parseFloat(parts[0]);
  const lng = parseFloat(parts[1]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  const encoded = parts.slice(2).join(",");
  let name = "";
  try {
    name = encoded ? decodeURIComponent(encoded) : "";
  } catch {
    name = encoded;
  }
  return { name: name || `${lat.toFixed(3)}, ${lng.toFixed(3)}`, lat: parts[0], lng: parts[1] };
}

const RADII = new Set(["3", "5", "10"]);

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; r?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const place = parsePlace(sp.a);
  const r = sp.r && RADII.has(sp.r) ? sp.r : "5";

  if (!place) {
    // No address yet — fall back to the generic card (the static
    // opengraph-image is removed, so set the default here).
    const d = "A sourced snapshot of what's physically near an address: data centers, the power grid, backup-generator emissions, air, and pending decisions.";
    return {
      title: "Look up an address",
      description: d,
      openGraph: { title: "Look up an address — Arounded", description: d, images: [{ url: "/api/og/near", width: 1200, height: 630 }] },
      twitter: { card: "summary_large_image", images: ["/api/og/near"] },
    };
  }

  // Plain page title; the layout template adds " · Arounded". Social cards show
  // standalone, so they keep the explicit brand.
  const title = `What's around ${place.name}`;
  const ogTitle = `What's around ${place.name} — Arounded`;
  const description = `Data centers, the power grid, backup-generator emissions, and pending decisions within ${r} miles of ${place.name}. Every source named.`;
  const ogUrl = `/api/og/near?a=${encodeURIComponent(sp.a ?? "")}&r=${r}`;

  return {
    title,
    description,
    openGraph: {
      title: ogTitle,
      description,
      images: [{ url: ogUrl, width: 1200, height: 630, alt: `What's around ${place.name}` }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: [ogUrl],
    },
  };
}

export default function NearPage() {
  return <NearClient />;
}
