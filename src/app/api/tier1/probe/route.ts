import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// SPIKE: inspect Tier-1 candidate layers (fields + NoVa sample) and discover the
// county's official data-center FeatureServer. Throwaway.

const BBOX = { xmin: -77.9, ymin: 38.75, xmax: -77.2, ymax: 39.35, spatialReference: { wkid: 4326 } };
const ARCGIS = "https://www.arcgis.com/sharing/rest/content/items";
const COUNTY_EXPERIENCE = "0c2021535c3f47589d1a10d6d0e2948c";

// Known candidate layers to inspect (from PEC/DEQ enumeration).
const PEC = "https://services3.arcgis.com/mTaShYKffyWc5uRb/arcgis/rest/services";
const DEQ = "https://apps.deq.virginia.gov/arcgis/rest/services/public/VA_Environmental_Justice_Communities/MapServer";
const KNOWN_LAYERS: { key: string; url: string }[] = [
  { key: "pec-proposed-substations", url: `${PEC}/Substations_Proposed_Contructed_031826_AS/FeatureServer/35` },
  { key: "pec-air-permits", url: `${PEC}/se_airpermits_V3/FeatureServer/0` },
  { key: "pec-data-centers", url: `${PEC}/Data_Centers_Virginia/FeatureServer/19` },
  { key: "deq-ej-communities", url: `${DEQ}/3` },
  { key: "deq-communities-of-color", url: `${DEQ}/1` },
  { key: "deq-low-income", url: `${DEQ}/2` },
];

async function fetchJson(url: string, ms = 10000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "arounded probe" }, cache: "no-store" });
    return res.ok ? await res.json().catch(() => null) : { _status: res.status };
  } catch (e) {
    return { _error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(t);
  }
}

async function fetchText(url: string, ms = 10000): Promise<string> {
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

async function inspect(url: string) {
  const geom = encodeURIComponent(JSON.stringify(BBOX));
  const common = `where=1%3D1&geometry=${geom}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects`;
  const meta = (await fetchJson(`${url}?f=json`)) as Record<string, unknown>;
  const count = (await fetchJson(`${url}/query?${common}&returnCountOnly=true&f=json`)) as Record<string, unknown>;
  const sample = (await fetchJson(`${url}/query?${common}&outFields=*&returnGeometry=false&resultRecordCount=1&f=json`)) as Record<string, unknown>;
  const feats = Array.isArray(sample?.features) ? (sample.features as { attributes?: Record<string, unknown> }[]) : [];
  return {
    name: meta?.name ?? null,
    geometryType: meta?.geometryType ?? null,
    fields: Array.isArray(meta?.fields) ? (meta.fields as { name: string }[]).map((f) => f.name) : null,
    bboxCount: count?.count ?? (count?.error as { message?: string } | undefined)?.message ?? count?._error ?? count?._status ?? null,
    sample: feats[0]?.attributes ?? null,
  };
}

export async function GET() {
  // A. Inspect known candidate layers.
  const layers: Record<string, unknown> = {};
  for (const l of KNOWN_LAYERS) layers[l.key] = { url: l.url, ...(await inspect(l.url)) };

  // B. Discover the county's official data-center service via its Experience app.
  const expData = await fetchText(`${ARCGIS}/${COUNTY_EXPERIENCE}/data?f=json`);
  const expInfo = (await fetchJson(`${ARCGIS}/${COUNTY_EXPERIENCE}?f=json`)) as Record<string, unknown>;
  const itemIdRe = /"itemId"\s*:\s*"([0-9a-f]{32})"/gi;
  const ids = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = itemIdRe.exec(expData))) ids.add(m[1]);
  const countyLayers: { title: unknown; url: unknown }[] = [];
  for (const id of Array.from(ids).slice(0, 10)) {
    const info = (await fetchJson(`${ARCGIS}/${id}?f=json`)) as Record<string, unknown>;
    if (info?.type === "Web Map") {
      const data = (await fetchJson(`${ARCGIS}/${id}/data?f=json`)) as Record<string, unknown>;
      const op = Array.isArray(data?.operationalLayers) ? (data.operationalLayers as Record<string, unknown>[]) : [];
      for (const l of op) countyLayers.push({ title: l.title, url: l.url });
    } else if (info?.type === "Feature Service") {
      countyLayers.push({ title: info?.title, url: info?.url });
    }
  }

  return NextResponse.json({
    ok: true,
    bbox: BBOX,
    layers,
    county: { experienceTitle: expInfo?.title, experienceType: expInfo?.type, dataLen: expData.length, layers: countyLayers },
  });
}
