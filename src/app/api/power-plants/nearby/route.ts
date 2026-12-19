import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// U.S. power plants from the EIA / HIFLD "Power Plants in the US" layer, hosted
// on Esri's ArcGIS (the same reliable org we use for transmission lines) —
// utility-scale generating plants with operator, fuel, and capacity. This
// replaced an OpenStreetMap/Overpass query whose single public endpoint was
// frequently overloaded (406/502) and silently emptied the layer.
const PLANTS_QUERY =
  "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Power_Plants_in_the_US/FeatureServer/0/query";

const MAX_RADIUS_MILES = 25;

type NormalizedPlant = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  source: string;
  fuel: string | null;
  capacity: string | null;
};

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

type GeoFeature = {
  type: "Feature";
  properties: Record<string, unknown> | null;
  geometry: { type: string; coordinates: [number, number] } | null;
};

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
    outFields: "Plant_Name,Utility_Na,PrimSource,Total_MW,source_des,City,State",
    returnGeometry: "true",
    geometryPrecision: "5",
    resultRecordCount: "500",
    f: "geojson",
  });

  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

  try {
    const res = await fetch(`${PLANTS_QUERY}?${params.toString()}`, {
      headers: { "User-Agent": "arounded civic map" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Power plants request failed (${res.status})`);
    const data: { features?: GeoFeature[] } = await res.json();

    const plants: NormalizedPlant[] = (data.features ?? [])
      .map((f): NormalizedPlant | null => {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) return null;
        const p = f.properties ?? {};
        const mw = toNumber(p.Total_MW);
        return {
          id: String(p.Plant_Name ?? coords.join(",")),
          name: str(p.Plant_Name) ?? "Power plant",
          lat: coords[1],
          lng: coords[0],
          source: str(p.Utility_Na) ? `${p.Utility_Na} · EIA` : "EIA / HIFLD",
          fuel: str(p.PrimSource),
          capacity: mw != null && mw > 0 ? `${Math.round(mw).toLocaleString()} MW` : str(p.source_des),
        };
      })
      .filter((p): p is NormalizedPlant => p !== null);

    return NextResponse.json({ ok: true, plants });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Unexpected error" }, { status: 502 });
  }
}
