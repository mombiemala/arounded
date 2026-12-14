import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// SPIKE: find the county's definition query for "Zoning Districts Allowing Data
// Centers by SPEX" (which filters the general zoning layer) and the zoning
// field schema. Throwaway.
const ARCGIS = "https://www.arcgis.com/sharing/rest/content/items";
const COUNTY_EXPERIENCE = "0c2021535c3f47589d1a10d6d0e2948c";
const ZONING = "https://logis.loudoun.gov/gis/rest/services/COL/Zoning/MapServer/3";

async function fj(url: string, ms = 10000): Promise<Record<string, unknown>> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "arounded probe" }, cache: "no-store" });
    return res.ok ? ((await res.json().catch(() => ({}))) as Record<string, unknown>) : { _status: res.status };
  } catch (e) {
    return { _error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(t);
  }
}
async function ftext(url: string, ms = 10000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "arounded probe" }, cache: "no-store" });
    return res.ok ? await res.text() : "";
  } catch {
    return "";
  } finally {
    clearTimeout(t);
  }
}

type Layer = { title?: unknown; url?: unknown; layerDefinition?: { definitionExpression?: unknown; where?: unknown }; layers?: Layer[] };
function walk(layers: unknown, out: Record<string, unknown>[]) {
  if (!Array.isArray(layers)) return;
  for (const l of layers as Layer[]) {
    out.push({
      title: l.title,
      url: l.url,
      definitionExpression: l.layerDefinition?.definitionExpression ?? l.layerDefinition?.where ?? null,
    });
    if (Array.isArray(l.layers)) walk(l.layers, out);
  }
}

export async function GET() {
  const expData = await ftext(`${ARCGIS}/${COUNTY_EXPERIENCE}/data?f=json`);
  const idRe = /"itemId"\s*:\s*"([0-9a-f]{32})"/gi;
  const ids = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = idRe.exec(expData))) ids.add(m[1]);

  const layers: Record<string, unknown>[] = [];
  for (const id of Array.from(ids).slice(0, 8)) {
    const info = await fj(`${ARCGIS}/${id}?f=json`);
    if (info.type === "Web Map") {
      const data = await fj(`${ARCGIS}/${id}/data?f=json`);
      walk(data.operationalLayers, layers);
    }
  }

  // Zoning layer schema + sample.
  const meta = await fj(`${ZONING}?f=json`);
  const sampleRes = await fj(`${ZONING}/query?where=1%3D1&outFields=*&returnGeometry=false&resultRecordCount=2&f=json`);
  const sampleFeats = Array.isArray(sampleRes.features) ? (sampleRes.features as { attributes?: Record<string, unknown> }[]) : [];

  return NextResponse.json({
    ok: true,
    zoningRelatedLayers: layers.filter((l) => /zoning|data center|spex|special exception/i.test(String(l.title ?? ""))),
    zoningFields: Array.isArray(meta.fields) ? (meta.fields as { name: string }[]).map((f) => f.name) : meta._status ?? meta._error,
    zoningName: meta.name ?? null,
    zoningSample: sampleFeats[0]?.attributes ?? null,
  });
}
