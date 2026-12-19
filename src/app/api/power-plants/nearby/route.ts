import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// OpenStreetMap power plants via the Overpass API. Data is ODbL-licensed
// (attribution + share-alike). Queried on demand by location.
//
// The public Overpass instances are frequently overloaded or in maintenance
// (a single one returns 429/406/504 or a non-JSON error page at random), so we
// rotate across several global mirrors and use the first that answers cleanly.
// Env-overridable (comma-separated) so the list can be retargeted without a
// deploy. Only globally-scoped instances belong here — regional mirrors (e.g.
// overpass.osm.ch) return 0 results for US queries.
const OVERPASS_ENDPOINTS: string[] = (
  process.env.OVERPASS_ENDPOINTS ||
  "https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// OSM's usage policy requires an identifying User-Agent; unidentified clients
// are commonly rejected (this is what caused the 406s this layer was seeing).
const USER_AGENT = "Arounded/1.0 (civic map; +https://arounded.heykamala.com)";

const MAX_RADIUS_MILES = 25;
const MILES_TO_METERS = 1609.344;
const MAX_RESULTS = 500;

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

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

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = toNumber(searchParams.get("lat"));
  const lng = toNumber(searchParams.get("lng"));
  const radiusMiles = Math.min(
    toNumber(searchParams.get("radius")) ?? 10,
    MAX_RADIUS_MILES
  );

  if (lat == null || lng == null) {
    return NextResponse.json(
      { ok: false, error: "lat and lng query params are required" },
      { status: 400 }
    );
  }

  const meters = Math.round(radiusMiles * MILES_TO_METERS);
  const query =
    `[out:json][timeout:25];` +
    `nwr[power=plant](around:${meters},${lat},${lng});` +
    `out center ${MAX_RESULTS};`;

  // Try each Overpass mirror until one returns parseable JSON. A mirror can
  // answer with an HTTP error, a non-JSON HTML error page, or a JSON body that
  // carries a `remark` runtime error — all of which we treat as a miss and move
  // on, so one flaky instance no longer empties the layer.
  async function queryOverpass(): Promise<OverpassElement[]> {
    const errors: string[] = [];
    for (const url of OVERPASS_ENDPOINTS) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 20_000);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
          body: `data=${encodeURIComponent(query)}`,
          cache: "no-store",
          signal: ctrl.signal,
        });
        if (!res.ok) {
          errors.push(`${hostOf(url)} ${res.status}`);
          continue;
        }
        const text = await res.text();
        let data: { elements?: OverpassElement[]; remark?: string };
        try {
          data = JSON.parse(text);
        } catch {
          errors.push(`${hostOf(url)} non-JSON`);
          continue; // HTML error page
        }
        if (data.remark && /error|timed out|runtime/i.test(data.remark)) {
          errors.push(`${hostOf(url)} remark`);
          continue;
        }
        return data.elements ?? [];
      } catch (e) {
        errors.push(`${hostOf(url)} ${e instanceof Error ? e.name : "failed"}`);
      } finally {
        clearTimeout(t);
      }
    }
    throw new Error(`all Overpass mirrors failed (${errors.join(", ")})`);
  }

  try {
    const elements = await queryOverpass();

    const plants: NormalizedPlant[] = elements
      .map((el): NormalizedPlant | null => {
        const elLat = el.lat ?? el.center?.lat ?? null;
        const elLng = el.lon ?? el.center?.lon ?? null;
        if (elLat == null || elLng == null) return null;
        const tags = el.tags ?? {};
        return {
          id: `${el.type}/${el.id}`,
          name: tags.name?.trim() || "Power plant",
          lat: elLat,
          lng: elLng,
          source: "OpenStreetMap",
          fuel: tags["plant:source"] ?? tags["generator:source"] ?? null,
          capacity: tags["plant:output:electricity"] ?? null,
        };
      })
      .filter((p): p is NormalizedPlant => p !== null);

    return NextResponse.json({ ok: true, plants });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
