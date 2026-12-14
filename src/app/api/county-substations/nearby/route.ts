import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Loudoun County's OFFICIAL substations — existing + pipeline/proposed — from
// the county's public "Existing & Potential Data Centers" GIS. Public county
// ArcGIS FeatureServers, queried per view by bbox.
const ORG = "https://services1.arcgis.com/MxjRokvPm7bjslyR/arcgis/rest/services";
const SOURCES: { category: "Existing" | "Proposed"; url: string }[] = [
  { category: "Existing", url: `${ORG}/Substations_Existing/FeatureServer/0` },
  { category: "Proposed", url: `${ORG}/Substations_Pipeline_July2/FeatureServer/1` },
];

const MAX_RADIUS_MILES = 30;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

function titleize(value: unknown): string | null {
  const s = value == null ? "" : String(value).trim();
  if (!s) return null;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

// Find the first property whose key matches a pattern (county field names vary).
function pick(props: Record<string, unknown>, re: RegExp): unknown {
  const key = Object.keys(props).find((k) => re.test(k));
  return key ? props[key] : null;
}

type GeoFeature = { properties: Record<string, unknown> | null; geometry: { type: string; coordinates: [number, number] } | null };

async function fetchSource(src: { category: string; url: string }, envelope: unknown) {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "true",
    resultRecordCount: "1000",
    f: "geojson",
  });
  try {
    const res = await fetch(`${src.url}/query?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) return { items: [], fields: [] as string[], sample: null as Record<string, unknown> | null };
    const data: { features?: GeoFeature[]; error?: unknown } = await res.json();
    if (data.error || !Array.isArray(data.features)) return { items: [], fields: [], sample: null };
    const items = data.features
      .map((f) => {
        const g = f.geometry;
        if (!g || g.type !== "Point") return null;
        const [lng, lat] = g.coordinates;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const p = f.properties ?? {};
        return {
          id: String(pick(p, /^objectid$/i) ?? `${lat},${lng}`),
          name: titleize(pick(p, /name|substation|station|label|facility/i)) ?? "Substation",
          lat,
          lng,
          category: src.category,
          status: (() => { const s = pick(p, /status|phase/i); return typeof s === "string" ? s : null; })(),
          voltage: toNumber(pick(p, /volt|_kv|kv_/i)),
          source: "Loudoun County GIS",
        };
      })
      .filter((x) => x !== null);
    const first = data.features[0]?.properties ?? null;
    return { items, fields: first ? Object.keys(first) : [], sample: first };
  } catch {
    return { items: [], fields: [] as string[], sample: null as Record<string, unknown> | null };
  }
}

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

  const results = await Promise.all(SOURCES.map((s) => fetchSource(s, envelope)));
  const substations = results.flatMap((r) => r.items);

  return NextResponse.json({
    ok: true,
    substations,
    _schema: { existing: { fields: results[0]?.fields, sample: results[0]?.sample }, proposed: { fields: results[1]?.fields, sample: results[1]?.sample } },
  });
}
