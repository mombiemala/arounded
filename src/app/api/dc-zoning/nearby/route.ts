import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Loudoun County zoning districts where data centers are allowed by Special
// Exception (SPEX) — i.e. where a new data center could be proposed. Uses the
// county's own criterion from its "Existing & Potential Data Centers" map:
// ZO_ZONE in these district codes, on the official county zoning layer.
const ZONING_QUERY =
  "https://logis.loudoun.gov/gis/rest/services/COL/Zoning/MapServer/3/query";
const WHERE = "ZO_ZONE IN ('IP','GI','OP','PDRDP','CLI','MRHI')";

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
    outFields: "ZO_ZONE,ZD_ZONE_NAME,ZD_ZONE_DESC,ZO_ORDINANCE",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.0001",
    resultRecordCount: "1500",
    f: "geojson",
  });

  try {
    const res = await fetch(`${ZONING_QUERY}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Loudoun County zoning request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const zones = {
      type: "FeatureCollection" as const,
      features: (data.features ?? [])
        .filter((f) => f.geometry != null)
        .map((f) => {
          const p = f.properties ?? {};
          return {
            type: "Feature" as const,
            properties: {
              zone: typeof p.ZO_ZONE === "string" ? p.ZO_ZONE : null,
              name: typeof p.ZD_ZONE_NAME === "string" ? p.ZD_ZONE_NAME : null,
              desc: typeof p.ZD_ZONE_DESC === "string" ? p.ZD_ZONE_DESC : null,
              ordinance: typeof p.ZO_ORDINANCE === "string" ? p.ZO_ORDINANCE : null,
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
