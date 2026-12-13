import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Loudoun County's OFFICIAL data-center layer — the parcels behind the county's
// public "Existing & Potential Data Centers" dashboard, updated roughly every 6
// months. Polygons carry a status (built / under construction / approved / in
// administrative or legislative process). Public county ArcGIS FeatureServer.
const QUERY_URL =
  "https://services1.arcgis.com/MxjRokvPm7bjslyR/arcgis/rest/services/Data_Center_Parcels/FeatureServer/0/query";

const MAX_RADIUS_MILES = 25;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

// Find a property whose key matches a pattern (county field names vary).
function pick(props: Record<string, unknown>, re: RegExp): unknown {
  const key = Object.keys(props).find((k) => re.test(k));
  return key ? props[key] : null;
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
    outFields: "*",
    returnGeometry: "true",
    geometryPrecision: "5",
    resultRecordCount: "1000",
    f: "geojson",
  });

  try {
    const res = await fetch(`${QUERY_URL}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Loudoun County request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();
    const features = data.features ?? [];

    const parcels = {
      type: "FeatureCollection" as const,
      features: features
        .filter((f) => f.geometry != null)
        .map((f) => {
          const p = f.properties ?? {};
          return {
            type: "Feature" as const,
            properties: {
              status: pick(p, /status|phase|category/i),
              name: pick(p, /name|project|site|owner|address/i),
            },
            geometry: f.geometry,
          };
        }),
    };

    // Expose the raw schema on the first feature so we can map fields exactly.
    const sampleFields = features[0]?.properties ? Object.keys(features[0].properties) : [];
    const sample = features[0]?.properties ?? null;

    return NextResponse.json({ ok: true, parcels, sampleFields, sample });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
