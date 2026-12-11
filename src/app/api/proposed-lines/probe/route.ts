import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// SPIKE: discover the FeatureServer(s) behind PEC's "Transmission Line Proposals"
// ArcGIS Experience app, so we can wire real proposed-route geometry. Throwaway.
const EXPERIENCE_ID = "59db41c1bae64305838c8219bfe2bcd9";
const ARCGIS = "https://www.arcgis.com/sharing/rest/content/items";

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

function serviceUrls(text: string): string[] {
  const re = /https?:\/\/[^"'\\\s]+?\/(?:FeatureServer|MapServer)(?:\/\d+)?/gi;
  return Array.from(new Set(text.match(re) ?? []));
}

function itemIds(text: string): string[] {
  const re = /"itemId"\s*:\s*"([0-9a-f]{32})"/gi;
  const ids = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) ids.add(m[1]);
  return Array.from(ids);
}

export async function GET() {
  const expInfo = (await fetchJson(`${ARCGIS}/${EXPERIENCE_ID}?f=json`)) as Record<string, unknown>;
  const expData = await fetchText(`${ARCGIS}/${EXPERIENCE_ID}/data?f=json`);

  const directServices = serviceUrls(expData);
  const referencedItems = itemIds(expData).slice(0, 20);

  // Resolve referenced items: web maps expose named operational layers.
  const webmaps: { itemId: string; type: unknown; title: unknown; layers: { title: unknown; url: unknown }[] }[] = [];
  const extraServices = new Set<string>();
  for (const id of referencedItems) {
    const info = (await fetchJson(`${ARCGIS}/${id}?f=json`)) as Record<string, unknown>;
    const type = info?.type;
    if (type === "Web Map") {
      const data = (await fetchJson(`${ARCGIS}/${id}/data?f=json`)) as Record<string, unknown>;
      const opLayers = Array.isArray(data?.operationalLayers) ? (data.operationalLayers as Record<string, unknown>[]) : [];
      const layers = opLayers.map((l) => ({ title: l.title, url: l.url }));
      for (const l of layers) if (typeof l.url === "string") extraServices.add(l.url);
      webmaps.push({ itemId: id, type, title: info?.title, layers });
    } else if (type === "Feature Service" && typeof info?.url === "string") {
      extraServices.add(info.url);
      webmaps.push({ itemId: id, type, title: info?.title, layers: [] });
    } else {
      webmaps.push({ itemId: id, type, title: info?.title, layers: [] });
    }
  }

  // For each discovered service, grab its name + layer list.
  const allServices = Array.from(new Set([...directServices, ...extraServices])).slice(0, 25);
  const serviceInfo: Record<string, unknown>[] = [];
  for (const svc of allServices) {
    const base = svc.replace(/\/\d+$/, "");
    const info = (await fetchJson(`${base}?f=json`)) as Record<string, unknown>;
    serviceInfo.push({
      url: svc,
      name: info?.name ?? null,
      layers: Array.isArray(info?.layers) ? (info.layers as Record<string, unknown>[]).map((l) => ({ id: l.id, name: l.name, geometryType: l.geometryType })) : null,
      error: info?._error ?? info?._status ?? null,
    });
  }

  return NextResponse.json({
    ok: true,
    experience: { type: expInfo?.type, title: expInfo?.title, url: expInfo?.url, dataLen: expData.length },
    referencedItemCount: referencedItems.length,
    webmaps,
    serviceInfo,
  });
}
