import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

// SPIKE: confirm which HIFLD transmission-line / substation ArcGIS endpoints are
// live and return data around Loudoun, and inspect their field schema. Throwaway
// diagnostic — fold the working endpoint into a real /nearby route, then delete.

const BBOX = { xmin: -77.95, ymin: 38.75, xmax: -77.15, ymax: 39.45, spatialReference: { wkid: 4326 } };

const CANDIDATES: { kind: string; url: string }[] = [
  { kind: "lines", url: "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/US_Electric_Power_Transmission_Lines/FeatureServer/0" },
  { kind: "lines", url: "https://services2.arcgis.com/LYMgRMwHfrWWEg3s/arcgis/rest/services/HIFLD_US_Electric_Power_Transmission_Lines/FeatureServer/0" },
  { kind: "lines", url: "https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/21" },
  { kind: "substations", url: "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Electric_Substations/FeatureServer/0" },
  { kind: "substations", url: "https://services5.arcgis.com/caWDr9qv9f34KIAZ/arcgis/rest/services/ElectricSubstations/FeatureServer/0" },
  { kind: "substations", url: "https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/20" },
];

async function fetchJson(url: string, ms = 9000): Promise<{ status: number; json: unknown } | { error: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "AroundedProbe/1.0" } });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(t);
  }
}

export async function GET() {
  const geom = encodeURIComponent(JSON.stringify(BBOX));
  const common = `where=1%3D1&geometry=${geom}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects`;

  const results: Record<string, unknown>[] = [];
  for (const c of CANDIDATES) {
    const countRes = await fetchJson(`${c.url}/query?${common}&returnCountOnly=true&f=json`);
    const sampleRes = await fetchJson(`${c.url}/query?${common}&outFields=*&returnGeometry=false&resultRecordCount=2&f=json`);
    const cj = "json" in countRes ? (countRes.json as Record<string, unknown> | null) : null;
    const sj = "json" in sampleRes ? (sampleRes.json as { fields?: { name: string }[]; features?: { attributes: Record<string, unknown> }[] } | null) : null;
    results.push({
      kind: c.kind,
      url: c.url,
      countStatus: "status" in countRes ? countRes.status : null,
      count: cj?.count ?? (cj?.error as { message?: string } | undefined)?.message ?? ("error" in countRes ? countRes.error : null),
      fields: sj?.fields?.map((f) => f.name) ?? null,
      sample: sj?.features?.[0]?.attributes ?? null,
    });
  }
  return NextResponse.json({ ok: true, bbox: BBOX, results });
}
