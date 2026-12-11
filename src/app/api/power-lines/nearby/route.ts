import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// HIFLD US Electric Power Transmission Lines, served as an ArcGIS FeatureServer
// (public, no key). Queried per view with a bounding-box envelope. Verified to
// return rich attributes (voltage, owner, status, endpoint substations) for the
// Loudoun / Prince William area.
const LINES_QUERY_URL =
  "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/US_Electric_Power_Transmission_Lines/FeatureServer/0/query";

const MAX_RADIUS_MILES = 25;
const MAX_RECORDS = 1000;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

// HIFLD stores names in ALL CAPS; title-case them for display.
function titleize(value: unknown): string | null {
  const s = value == null ? "" : String(value).trim();
  if (!s || s.toUpperCase() === "NOT AVAILABLE") return null;
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Llc|Lp|Pjm|Nv|Dc|Ac)\b/g, (m) => m.toUpperCase());
}

type ArcGisFeature = {
  type: "Feature";
  properties: Record<string, unknown> | null;
  geometry: unknown;
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = toNumber(searchParams.get("lat"));
  const lng = toNumber(searchParams.get("lng"));
  const radiusMiles = Math.min(toNumber(searchParams.get("radius")) ?? 10, MAX_RADIUS_MILES);

  if (lat == null || lng == null) {
    return NextResponse.json(
      { ok: false, error: "lat and lng query params are required" },
      { status: 400 }
    );
  }

  // ~69 miles per degree latitude; longitude degrees shrink toward the poles.
  const latDelta = radiusMiles / 69;
  const lngDelta = radiusMiles / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const envelope = {
    xmin: lng - lngDelta,
    ymin: lat - latDelta,
    xmax: lng + lngDelta,
    ymax: lat + latDelta,
    spatialReference: { wkid: 4326 },
  };

  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "ID,VOLTAGE,VOLT_CLASS,OWNER,STATUS,TYPE,SUB_1,SUB_2",
    returnGeometry: "true",
    resultRecordCount: String(MAX_RECORDS),
    f: "geojson",
  });

  try {
    const res = await fetch(`${LINES_QUERY_URL}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HIFLD transmission request failed (${res.status})`);

    const data: { features?: ArcGisFeature[] } = await res.json();
    const features = data.features ?? [];

    const lines = {
      type: "FeatureCollection" as const,
      features: features
        .filter((f) => f.geometry != null)
        .map((f) => {
          const p = f.properties ?? {};
          const volt = toNumber(p.VOLTAGE);
          return {
            type: "Feature" as const,
            properties: {
              id: String(p.ID ?? ""),
              // HIFLD uses negative sentinels for unknown voltage.
              voltage: volt != null && volt > 0 ? volt : null,
              voltClass: typeof p.VOLT_CLASS === "string" ? p.VOLT_CLASS : null,
              owner: titleize(p.OWNER),
              status: typeof p.STATUS === "string" ? p.STATUS : null,
              type: typeof p.TYPE === "string" ? p.TYPE : null,
              from: titleize(p.SUB_1),
              to: titleize(p.SUB_2),
            },
            geometry: f.geometry,
          };
        }),
    };

    return NextResponse.json({ ok: true, lines });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
