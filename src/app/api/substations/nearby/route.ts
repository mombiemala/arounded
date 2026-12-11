import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// HIFLD Electric Substations (facilities >= 69 kV). No single stable public
// FeatureServer, so we try known national mirrors in order and, as a last
// resort, resolve the canonical ArcGIS item to its live service URL. The first
// endpoint that returns features inside the view wins. All are queried with a
// bounding-box envelope (public, no key).
const STATIC_CANDIDATES = [
  "https://services5.arcgis.com/HDRa0B57OVrv2E1q/arcgis/rest/services/Electric_Substations/FeatureServer/0",
  "https://services.arcgis.com/u2lwe9zFvnPuAwZs/arcgis/rest/services/HIFLD/FeatureServer/0",
];
// Canonical HIFLD "Electric Substations" ArcGIS Online item.
const CANONICAL_ITEM_ID = "6ce38a6cb3124ea4a91b37ac8be3730f";

const MAX_RADIUS_MILES = 25;
const MAX_RECORDS = 1000;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

function titleize(value: unknown): string | null {
  const s = value == null ? "" : String(value).trim();
  if (!s || s.toUpperCase() === "NOT AVAILABLE") return null;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

type GeoJsonPoint = { type: "Point"; coordinates: [number, number] };
type GeoJsonFeature = { properties: Record<string, unknown> | null; geometry: GeoJsonPoint | null };

type Substation = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status: string | null;
  maxVolt: number | null;
  lines: number | null;
  source: string;
};

function buildQuery(baseUrl: string, envelope: unknown): string {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "true",
    resultRecordCount: String(MAX_RECORDS),
    f: "geojson",
  });
  return `${baseUrl}/query?${params.toString()}`;
}

async function fetchCandidate(baseUrl: string, envelope: unknown): Promise<Substation[] | null> {
  try {
    const res = await fetch(buildQuery(baseUrl, envelope), {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data: { features?: GeoJsonFeature[]; error?: unknown } = await res.json();
    if (data.error || !Array.isArray(data.features)) return null;

    const host = new URL(baseUrl).host;
    return data.features
      .map((f): Substation | null => {
        const g = f.geometry;
        if (!g || g.type !== "Point") return null;
        const [lng, lat] = g.coordinates;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const p = f.properties ?? {};
        const maxVolt = toNumber(p.MAX_VOLT);
        // HIFLD leaves many substations unnamed as "UNKNOWN<id>"; show a generic label.
        const rawName = p.NAME == null ? "" : String(p.NAME).trim();
        const named = /^unknown/i.test(rawName) ? null : titleize(rawName);
        return {
          id: String(p.ID ?? p.OBJECTID ?? `${lat},${lng}`),
          name: named ?? "Substation",
          lat,
          lng,
          status: typeof p.STATUS === "string" ? p.STATUS : null,
          maxVolt: maxVolt != null && maxVolt > 0 ? maxVolt : null,
          lines: toNumber(p.LINES),
          source: `HIFLD via ${host}`,
        };
      })
      .filter((s): s is Substation => s !== null);
  } catch {
    return null;
  }
}

// Resolve the canonical ArcGIS item to its FeatureServer URL (www.arcgis.com is
// reachable from the server even though the hosted-tile hosts vary).
async function resolveCanonical(): Promise<string | null> {
  try {
    const res = await fetch(
      `https://www.arcgis.com/sharing/rest/content/items/${CANONICAL_ITEM_ID}?f=json`,
      { headers: { "User-Agent": "arounded civic map" }, cache: "no-store" }
    );
    if (!res.ok) return null;
    const data: { url?: string; type?: string } = await res.json();
    if (!data.url) return null;
    // Item URL points at the service root; layer 0 is the substations layer.
    return data.url.replace(/\/$/, "") + "/0";
  } catch {
    return null;
  }
}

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

  const latDelta = radiusMiles / 69;
  const lngDelta = radiusMiles / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const envelope = {
    xmin: lng - lngDelta,
    ymin: lat - latDelta,
    xmax: lng + lngDelta,
    ymax: lat + latDelta,
    spatialReference: { wkid: 4326 },
  };

  const tried: string[] = [];
  for (const url of STATIC_CANDIDATES) {
    tried.push(new URL(url).host);
    const result = await fetchCandidate(url, envelope);
    if (result && result.length > 0) {
      return NextResponse.json({ ok: true, substations: result, endpoint: new URL(url).host });
    }
  }

  const canonical = await resolveCanonical();
  if (canonical) {
    tried.push(`canonical:${new URL(canonical).host}`);
    const result = await fetchCandidate(canonical, envelope);
    if (result && result.length > 0) {
      return NextResponse.json({ ok: true, substations: result, endpoint: new URL(canonical).host });
    }
  }

  // No endpoint returned features; surface what we tried so the layer can fail soft.
  return NextResponse.json({ ok: true, substations: [], endpoint: null, tried });
}
