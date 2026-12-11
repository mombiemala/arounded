import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Virginia DEQ air permits for stationary diesel generators (overwhelmingly
// data-center backup fleets), digitized by the Piedmont Environmental Council.
// Each site carries generator counts, rated capacity, and permitted annual
// emissions. Public ArcGIS FeatureServer, queried per view by bbox.
const QUERY_URL =
  "https://services3.arcgis.com/mTaShYKffyWc5uRb/arcgis/rest/services/se_airpermits_V3/FeatureServer/0/query";

const MAX_RADIUS_MILES = 30;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

type GeoFeature = { properties: Record<string, unknown> | null; geometry: { type: string; coordinates: [number, number] } | null };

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
    resultRecordCount: "500",
    f: "geojson",
  });

  try {
    const res = await fetch(`${QUERY_URL}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`DEQ air-permits request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const airPermits = (data.features ?? [])
      .map((f) => {
        const g = f.geometry;
        if (!g || g.type !== "Point") return null;
        const [lng2, lat2] = g.coordinates;
        if (!Number.isFinite(lat2) || !Number.isFinite(lng2)) return null;
        const p = f.properties ?? {};
        const name = typeof p.Site_Name === "string" ? p.Site_Name.trim().replace(/\s+/g, " ") : "Permitted site";
        return {
          id: String(p.Registration_No ?? p.FID ?? `${lat2},${lng2}`),
          name,
          lat: lat2,
          lng: lng2,
          county: typeof p.County === "string" ? p.County : null,
          year: toNumber(p.Year_of_Permit),
          generators: toNumber(p.Number_of_Generators),
          capacityKw: toNumber(p["Total_Rated_Capacity__kW_"]),
          no2: toNumber(p.NO2),
          pm: toNumber(p["PM10_2_5"]),
          permitUrl: typeof p.Link === "string" ? p.Link : null,
          source: "Virginia DEQ (via PEC)",
        };
      })
      .filter((s) => s !== null);

    return NextResponse.json({ ok: true, airPermits });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
