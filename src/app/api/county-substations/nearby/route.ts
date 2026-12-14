import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Loudoun County's OFFICIAL substations — existing + pipeline/proposed — from
// the county's public data-center GIS. These are parcel polygons (like the
// data-center parcels). Public county ArcGIS FeatureServers, queried per view.
const ORG = "https://services1.arcgis.com/MxjRokvPm7bjslyR/arcgis/rest/services";
const SOURCES: { category: "Existing" | "Proposed"; candidates: string[] }[] = [
  {
    category: "Existing",
    candidates: [
      `${ORG}/Substations_Existing/FeatureServer/1`,
      `${ORG}/Substations_Existing/FeatureServer/0`,
    ],
  },
  {
    category: "Proposed",
    candidates: [
      `${ORG}/Substations_Pipeline_July2/FeatureServer/1`,
      `${ORG}/Substations_Pipeline/FeatureServer/0`,
    ],
  },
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
function pick(props: Record<string, unknown>, re: RegExp): unknown {
  const key = Object.keys(props).find((k) => re.test(k));
  return key ? props[key] : null;
}

type GeoFeature = { type: "Feature"; properties: Record<string, unknown> | null; geometry: unknown };

async function queryUrl(url: string, envelope: unknown): Promise<GeoFeature[] | null> {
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
    maxAllowableOffset: "0.00008",
    resultRecordCount: "1000",
    f: "geojson",
  });
  try {
    const res = await fetch(`${url}/query?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data: { features?: GeoFeature[]; error?: unknown } = await res.json();
    if (data.error || !Array.isArray(data.features)) return null;
    return data.features;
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
    return NextResponse.json({ ok: false, error: "lat and lng query params are required" }, { status: 400 });
  }

  const latDelta = radiusMiles / 69;
  const lngDelta = radiusMiles / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const envelope = { xmin: lng - lngDelta, ymin: lat - latDelta, xmax: lng + lngDelta, ymax: lat + latDelta, spatialReference: { wkid: 4326 } };

  const diag: Record<string, number | null> = {};
  const out: GeoFeature[] = [];

  for (const src of SOURCES) {
    for (const url of src.candidates) {
      const feats = await queryUrl(url, envelope);
      const key = url.replace(ORG + "/", "");
      diag[key] = feats ? feats.length : null;
      if (feats && feats.length > 0) {
        for (const f of feats) {
          if (!f.geometry) continue;
          const p = f.properties ?? {};
          out.push({
            type: "Feature",
            properties: {
              category: src.category,
              name: titleize(pick(p, /^name$|substation|station|label|display/i)) ?? "Substation",
              status: (() => { const s = pick(p, /status|type|phase/i); return typeof s === "string" ? s : null; })(),
              application: (() => { const a = pick(p, /application|case/i); return typeof a === "string" ? a : null; })(),
              acres: toNumber(pick(p, /acre/i)),
              zoning: (() => { const z = pick(p, /zoning/i); return typeof z === "string" ? z : null; })(),
              district: (() => { const d = pick(p, /district/i); return typeof d === "string" ? d : null; })(),
            },
            geometry: f.geometry,
          } as GeoFeature);
        }
        break; // first candidate with data wins for this category
      }
    }
  }

  return NextResponse.json({
    ok: true,
    substations: { type: "FeatureCollection" as const, features: out },
    diag,
  });
}
