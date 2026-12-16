import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Prince William County's official parcel layer, filtered to parcels the county
// has classified for data-center use. PWC tags these in the assessment "use
// description" with a "DataCenter - ..." prefix (e.g. "DataCenter - Technology
// Services", "DataCenter - Vacant Land"), which lets us show the county's own
// record of data-center property the same way we show Loudoun's parcel layer.
const PARCELS_QUERY =
  "https://gisweb.pwcva.gov/arcgis/rest/services/Maps/APN/MapServer/0/query";
const WHERE = "UseDescription LIKE 'DataCenter%'";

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
    outFields: "GPIN,FullAddress,Acreage,CAMA_OWNER_CUR,UseDescription",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.00005",
    resultRecordCount: "1500",
    f: "geojson",
  });

  try {
    const res = await fetch(`${PARCELS_QUERY}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Prince William County parcel request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

    let built = 0;
    let vacant = 0;

    const dataCenters = {
      type: "FeatureCollection" as const,
      features: (data.features ?? [])
        .filter((f) => f.geometry != null)
        .map((f) => {
          const p = f.properties ?? {};
          const use = str(p.UseDescription);
          // "DataCenter - Vacant Land" / "...Vacant w Incidental Structure" = land
          // held/designated for a data center but not yet built; everything else
          // sits on a parcel already in data-center-related use.
          const isVacant = use != null && /vacant/i.test(use);
          if (isVacant) vacant += 1;
          else built += 1;
          return {
            type: "Feature" as const,
            properties: {
              gpin: str(p.GPIN),
              address: str(p.FullAddress),
              owner: str(p.CAMA_OWNER_CUR),
              acres: toNumber(p.Acreage),
              use,
              category: isVacant ? "vacant" : "built",
            },
            geometry: f.geometry,
          };
        }),
    };

    return NextResponse.json({ ok: true, built, vacant, dataCenters });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
