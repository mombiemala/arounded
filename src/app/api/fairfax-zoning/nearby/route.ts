import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Fairfax County zoning districts where a data center can be built by right
// (no public hearing) under the September 2024 Zoning Ordinance: the I-5 and
// I-6 heavy-industrial districts. This is Fairfax's "where data centers go"
// layer, the analog to Loudoun's SPEX zoning.
const ZONING_QUERY =
  "https://www.fairfaxcounty.gov/euclid/rest/services/GIS/Zoning/MapServer/0/query";
const WHERE = "ZONECODE IN ('I-5','I-6')";

const MAX_RADIUS_MILES = 25;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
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
    where: WHERE,
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "ZONECODE,ZONETYPE,PROFFER",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.0001",
    resultRecordCount: "1000",
    f: "geojson",
  });

  try {
    const res = await fetch(`${ZONING_QUERY}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Fairfax County zoning request failed (${res.status})`);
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
              zone: str(p.ZONECODE),
              type: str(p.ZONETYPE),
              proffer: str(p.PROFFER),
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
