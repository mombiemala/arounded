import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Real proposed-transmission route geometry, digitized by the Piedmont
// Environmental Council from PJM/Dominion filings and published on PEC's
// ArcGIS org. Each entry is one project's polyline FeatureServer. Queried per
// view with a bounding-box envelope; attributes below enrich PEC's geometry.
const PEC = "https://services3.arcgis.com/mTaShYKffyWc5uRb/arcgis/rest/services";
const SOURCE_URL = "https://experience.arcgis.com/experience/59db41c1bae64305838c8219bfe2bcd9";

type Source = {
  id: string;
  name: string;
  voltageKv: number | null;
  developer: string;
  status: string;
  inService: string | null;
  url: string;
};

const SOURCES: Source[] = [
  { id: "aspen-golden", name: "Aspen–Golden", voltageKv: 500, developer: "Dominion Energy", status: "Approved — in permitting", inService: null, url: `${PEC}/Aspen_Golden/FeatureServer/0` },
  { id: "golden-mars", name: "Golden–Mars", voltageKv: 500, developer: "Dominion Energy", status: "Approved — in permitting", inService: "Target in service June 1, 2028", url: `${PEC}/Mars_Golden_Route4/FeatureServer/0` },
  { id: "wishingstar-mars", name: "Wishing Star–Mars", voltageKv: 500, developer: "Dominion Energy", status: "Approved — in permitting", inService: null, url: `${PEC}/WishingStar_Mars/FeatureServer/0` },
  { id: "northanna-bristers", name: "North Anna–Bristers", voltageKv: 500, developer: "Dominion Energy", status: "Approved baseline project (PJM)", inService: null, url: `${PEC}/North_Anna_to_Bristers_Main_Segments/FeatureServer/0` },
  { id: "valleylink-north", name: "Valley Link North", voltageKv: 765, developer: "Valley Link Transmission", status: "Selected — PJM RTEP", inService: null, url: `${PEC}/ValleyLinkNorth_October2026/FeatureServer/0` },
  { id: "rtep275-hvdc", name: "RTEP 2025 Window 1 — Proposal 275 (HVDC)", voltageKv: 525, developer: "PJM 2025 RTEP Window 1", status: "Shortlisted", inService: null, url: `${PEC}/Shortlisted_RTEP_2025_Window1_HVDC_Portfolio_1A_275/FeatureServer/32` },
];

const MAX_RADIUS_MILES = 60; // proposed corridors are long; show them from farther out

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

type GeoFeature = { type: "Feature"; properties: Record<string, unknown> | null; geometry: unknown };

async function fetchSource(src: Source, envelope: unknown): Promise<GeoFeature[]> {
  const params = new URLSearchParams({
    where: "1=1",
    geometry: JSON.stringify(envelope),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "*",
    returnGeometry: "true",
    resultRecordCount: "200",
    f: "geojson",
  });
  try {
    const res = await fetch(`${src.url}/query?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data: { features?: GeoFeature[]; error?: unknown } = await res.json();
    if (data.error || !Array.isArray(data.features)) return [];
    return data.features
      .filter((f) => f.geometry != null)
      .map((f) => ({
        type: "Feature" as const,
        properties: {
          project: src.name,
          voltage: src.voltageKv,
          developer: src.developer,
          status: src.status,
          inService: src.inService,
          source: "Piedmont Environmental Council",
          sourceUrl: SOURCE_URL,
        },
        geometry: f.geometry,
      }));
  } catch {
    return [];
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

  const groups = await Promise.all(SOURCES.map((s) => fetchSource(s, envelope)));
  const features = groups.flat();

  return NextResponse.json({
    ok: true,
    lines: { type: "FeatureCollection" as const, features },
  });
}
