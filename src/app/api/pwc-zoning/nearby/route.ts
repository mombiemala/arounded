import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Prince William County's Data Center Opportunity Zone Overlay District — the
// area the county has designated where data centers are encouraged (by-right in
// the overlay's office/industrial districts, per Zoning Ordinance Sec. 32-509).
// This is PWC's own "where data centers go" designation, the analog to Loudoun's
// SPEX-eligible zoning layer.
const ZONING_QUERY =
  "https://gisweb.pwcva.gov/arcgis/rest/services/Planning/Zoning/MapServer/7/query";

const MAX_RADIUS_MILES = 25;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

// The ordinance link field holds a snippet of HTML (<p><a href=...>). Pull the
// bare URL out so the client can render a clean link.
function extractHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = value.match(/href=["']?(https?:\/\/[^"'>\s]+)/i);
  return m ? m[1] : null;
}

type GeoFeature = { type: "Feature"; properties: Record<string, unknown> | null; geometry: unknown };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = toNumber(searchParams.get("lat"));
  const lng = toNumber(searchParams.get("lng"));
  const radiusMiles = Math.min(toNumber(searchParams.get("radius")) ?? 10, MAX_RADIUS_MILES);

  if (lat == null || lng == null) {
    return NextResponse.json({ ok: false, error: "lat and lng query params are required" }, { status: 400 });
  }

  const latDelta = radiusMiles / 69;
  const lngDelta = radiusMiles / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const envelope = { xmin: lng - lngDelta, ymin: lat - latDelta, xmax: lng + lngDelta, ymax: lat + latDelta, spatialReference: { wkid: 4326 } };

  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "CaseName,GISAcreage,CaseNumber,OrdinanceNumber,ZoningOrdinanceLink",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.0002",
    resultRecordCount: "50",
    f: "geojson",
  });

  try {
    const res = await fetch(`${ZONING_QUERY}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Prince William County zoning request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

    const zones = {
      type: "FeatureCollection" as const,
      features: (data.features ?? [])
        .filter((f) => f.geometry != null)
        .map((f) => {
          const p = f.properties ?? {};
          return {
            type: "Feature" as const,
            properties: {
              name: str(p.CaseName) ?? "Data Center Opportunity Zone",
              acres: toNumber(p.GISAcreage),
              caseNumber: str(p.CaseNumber),
              ordinanceNumber: str(p.OrdinanceNumber),
              link: extractHref(p.ZoningOrdinanceLink),
            },
            geometry: f.geometry,
          };
        }),
    };

    return NextResponse.json({ ok: true, zones });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
