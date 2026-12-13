import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// SPIKE: find Loudoun County's official data-center FeatureServer/MapServer layer
// and inspect its schema. Enumerates the county ArcGIS directory and walks the
// county "Existing & Potential Data Centers" web map. Throwaway.
const LOGIS = "https://logis.loudoun.gov/gis/rest/services";
const ARCGIS = "https://www.arcgis.com/sharing/rest/content/items";
const COUNTY_EXPERIENCE = "0c2021535c3f47589d1a10d6d0e2948c";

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

type WalkedLayer = { title: unknown; url: unknown; layerType: unknown; itemId: unknown };
function walk(layers: unknown, out: WalkedLayer[]) {
  if (!Array.isArray(layers)) return;
  for (const l of layers as Record<string, unknown>[]) {
    out.push({ title: l.title, url: l.url, layerType: l.layerType, itemId: l.itemId });
    if (Array.isArray(l.layers)) walk(l.layers, out);
  }
}

export async function GET() {
  // 1. County ArcGIS directory — root folders + COL folder services.
  const root = await fj(`${LOGIS}?f=json`);
  const col = await fj(`${LOGIS}/COL?f=json`);
  const rootServices = Array.isArray(root.services) ? (root.services as { name: string; type: string }[]) : [];
  const colServices = Array.isArray(col.services) ? (col.services as { name: string; type: string }[]) : [];
  const allServices = [...rootServices, ...colServices];

  // 2. Any service whose name hints at data centers — inspect its layers.
  const candidateNames = Array.from(new Set(allServices.filter((s) => /data|dc|center/i.test(s.name)).map((s) => `${s.name}|${s.type}`)));
  const serviceDefs: Record<string, unknown>[] = [];
  for (const nt of candidateNames.slice(0, 8)) {
    const [name, type] = nt.split("|");
    const def = await fj(`${LOGIS}/${name}/${type}?f=json`);
    serviceDefs.push({
      name,
      type,
      layers: Array.isArray(def.layers) ? (def.layers as { id: number; name: string; geometryType?: string }[]).map((l) => ({ id: l.id, name: l.name, geometryType: l.geometryType })) : def._status ?? def._error ?? null,
    });
  }

  // 3. Walk the county web map operational layers (incl. group sublayers).
  const expData = await ftext(`${ARCGIS}/${COUNTY_EXPERIENCE}/data?f=json`);
  const idRe = /"itemId"\s*:\s*"([0-9a-f]{32})"/gi;
  const ids = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = idRe.exec(expData))) ids.add(m[1]);
  const webmapLayers: WalkedLayer[] = [];
  for (const id of Array.from(ids).slice(0, 8)) {
    const info = await fj(`${ARCGIS}/${id}?f=json`);
    if (info.type === "Web Map") {
      const data = await fj(`${ARCGIS}/${id}/data?f=json`);
      walk(data.operationalLayers, webmapLayers);
    }
  }

  return NextResponse.json({
    ok: true,
    rootFolders: root.folders ?? null,
    colServiceNames: colServices.map((s) => `${s.name} (${s.type})`),
    candidateServiceDefs: serviceDefs,
    webmapLayers: webmapLayers.filter((l) => /data|center|application/i.test(String(l.title ?? "")) || l.url),
  });
}
