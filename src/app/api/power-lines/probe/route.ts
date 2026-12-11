import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

// SPIKE: locate a working substations endpoint. The transmission-lines source is
// already confirmed (FiaPA4ga0iQKduv3). Throwaway diagnostic — delete once the
// real /nearby route is built.

const BBOX = { xmin: -77.95, ymin: 38.75, xmax: -77.15, ymax: 39.45, spatialReference: { wkid: 4326 } };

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

// Diagnose one substations/point layer: layer metadata, total feature count,
// and bbox count via envelope intersect.
async function diagnose(url: string) {
  const geom = encodeURIComponent(JSON.stringify(BBOX));
  const common = `where=1%3D1&geometry=${geom}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects`;
  const meta = await fetchJson(`${url}?f=json`);
  const total = await fetchJson(`${url}/query?where=1%3D1&returnCountOnly=true&f=json`);
  const bbox = await fetchJson(`${url}/query?${common}&returnCountOnly=true&f=json`);
  const sample = await fetchJson(`${url}/query?${common}&outFields=*&returnGeometry=true&resultRecordCount=2&f=geojson`);
  const mj = "json" in meta ? (meta.json as Record<string, unknown> | null) : null;
  const sj = "json" in sample ? (sample.json as { features?: { properties?: Record<string, unknown>; geometry?: unknown }[] } | null) : null;
  return {
    url,
    metaStatus: "status" in meta ? meta.status : meta,
    name: mj?.name ?? null,
    geometryType: mj?.geometryType ?? null,
    extent: mj?.extent ?? null,
    fieldNames: Array.isArray(mj?.fields) ? (mj!.fields as { name: string }[]).map((f) => f.name) : null,
    totalCount: "json" in total ? (total.json as { count?: number; error?: { message?: string } })?.count ?? (total.json as { error?: { message?: string } })?.error?.message : total,
    bboxCount: "json" in bbox ? (bbox.json as { count?: number; error?: { message?: string } })?.count ?? (bbox.json as { error?: { message?: string } })?.error?.message : bbox,
    sampleProps: sj?.features?.[0]?.properties ?? null,
    sampleGeom: sj?.features?.[0]?.geometry ?? null,
  };
}

export async function GET() {
  // Enumerate the org that serves the confirmed transmission lines — likely hosts substations too.
  const dir = await fetchJson("https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services?f=json");
  const dirJson = "json" in dir ? (dir.json as { services?: { name: string; type: string }[] } | null) : null;
  const orgServices = dirJson?.services?.map((s) => `${s.name} (${s.type})`) ?? ("error" in dir ? dir.error : null);

  const substationCandidates = [
    "https://services.arcgis.com/G4S1dGvn7PIgYd6Y/arcgis/rest/services/HIFLD_electric_power_substations/FeatureServer/0",
  ];
  const substations = [];
  for (const u of substationCandidates) substations.push(await diagnose(u));

  return NextResponse.json({ ok: true, bbox: BBOX, orgServices, substations });
}
