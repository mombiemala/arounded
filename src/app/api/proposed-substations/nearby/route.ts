import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Proposed & newly-constructed substations, digitized by the Piedmont
// Environmental Council. Complements the existing HIFLD substations layer with
// what's planned. Public ArcGIS FeatureServer, queried per view by bbox.
const QUERY_URL =
  "https://services3.arcgis.com/mTaShYKffyWc5uRb/arcgis/rest/services/Substations_Proposed_Contructed_031826_AS/FeatureServer/35/query";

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
    if (!res.ok) throw new Error(`PEC substations request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const proposedSubstations = (data.features ?? [])
      .map((f) => {
        const g = f.geometry;
        if (!g || g.type !== "Point") return null;
        const [lng2, lat2] = g.coordinates;
        if (!Number.isFinite(lat2) || !Number.isFinite(lng2)) return null;
        const p = f.properties ?? {};
        const status = typeof p.Status === "string" ? p.Status.trim() : null;
        // This layer also carries existing substations (which duplicate the
        // HIFLD layer); keep only the proposed / newly-built ones.
        if (status && status.toLowerCase() === "existing") return null;
        return {
          id: String(p.OBJECTID ?? `${lat2},${lng2}`),
          name: titleize(p.Substation) ?? "Substation",
          lat: lat2,
          lng: lng2,
          status: status ? status.charAt(0) + status.slice(1).toLowerCase() : null,
          notes: typeof p.Notes === "string" ? p.Notes : null,
          source: "Piedmont Environmental Council",
        };
      })
      .filter((s) => s !== null);

    return NextResponse.json({ ok: true, proposedSubstations });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
