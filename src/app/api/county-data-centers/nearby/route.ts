import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Loudoun County's OFFICIAL data-center layer — the parcels behind the county's
// public "Existing & Potential Data Centers" dashboard, updated roughly every 6
// months. Polygons carry Category (Existing / Proposed), a granular PlanStatus
// (Built, Under Construction, Approved, In Administrative Process, In
// Legislative Process), owner, acreage, and square footage. Public county
// ArcGIS FeatureServer, queried per view by bbox and lightly simplified.
const QUERY_URL =
  "https://services1.arcgis.com/MxjRokvPm7bjslyR/arcgis/rest/services/Data_Center_Parcels/FeatureServer/0/query";

const MAX_RADIUS_MILES = 25;
const OUT_FIELDS =
  "Category,Subcategory,PlanStatus,Owner,UseDisplay,GIS_Acres,TotalSFPerEntry,Zoning,ElectionDistrict,ZoningCaseNumbers,ProjectID";

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

function titleize(value: unknown): string | null {
  const s = value == null ? "" : String(value).replace(/\\/g, "").trim();
  if (!s) return null;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Llc|Lp|Iad)\b/g, (m) => m.toUpperCase());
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
    outFields: OUT_FIELDS,
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.00008", // ~9 m; simplifies parcel outlines to keep payload small
    resultRecordCount: "1500",
    f: "geojson",
  });

  try {
    const res = await fetch(`${QUERY_URL}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Loudoun County request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const parcels = {
      type: "FeatureCollection" as const,
      features: (data.features ?? [])
        .filter((f) => f.geometry != null)
        .map((f) => {
          const p = f.properties ?? {};
          const sf = toNumber(p.TotalSFPerEntry);
          return {
            type: "Feature" as const,
            properties: {
              category: typeof p.Category === "string" ? p.Category : null, // Existing | Proposed
              status: typeof p.PlanStatus === "string" ? p.PlanStatus : (typeof p.Subcategory === "string" ? p.Subcategory : null),
              name: titleize(p.Owner) ?? (typeof p.UseDisplay === "string" ? p.UseDisplay : "Data center"),
              acres: toNumber(p.GIS_Acres),
              sqft: sf,
              zoning: typeof p.Zoning === "string" ? p.Zoning : null,
              district: typeof p.ElectionDistrict === "string" ? p.ElectionDistrict : null,
              cases: typeof p.ZoningCaseNumbers === "string" ? p.ZoningCaseNumbers : null,
            },
            geometry: f.geometry,
          };
        }),
    };

    return NextResponse.json({ ok: true, parcels });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
