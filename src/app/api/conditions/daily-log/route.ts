import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";

export const dynamic = "force-dynamic";

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function cToF(c: number) {
  return (c * 9) / 5 + 32;
}

type DailyResp = {
  daily?: {
    time?: string[];
    temperature_2m_max?: (number | null)[];
    pm2_5_max?: (number | null)[];
    us_aqi_max?: (number | null)[];
  };
};

// Fail-soft JSON fetch: a short timeout and one retry, returning null instead
// of throwing. A transient Open-Meteo blip should skip that datum, never abort
// the whole run.
async function fetchDaily(url: string): Promise<DailyResp | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
      if (res.ok) return (await res.json()) as DailyResp;
    } catch {
      // network/abort — fall through to retry
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}

function getWeatherDailyMax(lat: number, lng: number, start: string, end: string) {
  return fetchDaily(
    `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${lat}&longitude=${lng}` +
      `&daily=temperature_2m_max` +
      `&start_date=${start}&end_date=${end}` +
      `&temperature_unit=celsius&timezone=auto`
  );
}

function getAirDaily(lat: number, lng: number, start: string, end: string) {
  return fetchDaily(
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
      `?latitude=${lat}&longitude=${lng}` +
      `&daily=pm2_5_max,us_aqi_max` +
      `&start_date=${start}&end_date=${end}` +
      `&timezone=auto`
  );
}

async function getSmokePresent(lat: number, lng: number): Promise<boolean | null> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) return null;

  try {
    const u = await fetch(`${siteUrl}/api/smoke/latest-url`, { cache: "no-store" });
    if (!u.ok) return null;
    const { url } = await u.json();
    if (!url) return null;

    const geoRes = await fetch(url, { cache: "no-store" });
    if (!geoRes.ok) return null;

    const geojson = await geoRes.json();
    const pt = point([lng, lat]);

    for (const f of geojson?.features ?? []) {
      if (!f?.geometry) continue;

      try {
        if (booleanPointInPolygon(pt, f)) {
          return true;
        }
      } catch {
        // ignore malformed geometries
      }
    }

    return false;
  } catch {
    // Network/parse failure — treat smoke as unknown rather than failing the run.
    return null;
  }
}

// Note: this endpoint is intentionally not behind the cron guard — it is also
// invoked client-side (after a user saves a place) to populate history right
// away. It only writes benign weather/air history for saved places.
export async function GET() {
  try {
    const supabase = getSupabase();
    const { data: places, error } = await supabase
      .from("saved_places")
      .select("id, lat, lng");

    if (error) throw error;

    const today = new Date();
    const end = today.toISOString().slice(0, 10);
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - 90);
    const start = startDate.toISOString().slice(0, 10);

    let written = 0;
    let skipped = 0;
    let errored = 0;

    for (const p of places ?? []) {
      // One place's failure must not sink the batch.
      try {
        const [w, a] = await Promise.all([
          getWeatherDailyMax(p.lat, p.lng, start, end),
          getAirDaily(p.lat, p.lng, start, end),
        ]);

        // Both sources unreachable for this place this run — leave history as-is.
        if (!w && !a) {
          skipped++;
          continue;
        }

        const dates: string[] = w?.daily?.time ?? a?.daily?.time ?? [];
        const highsC = w?.daily?.temperature_2m_max ?? [];
        const pm25max = a?.daily?.pm2_5_max ?? [];
        const aqiMax = a?.daily?.us_aqi_max ?? [];

        for (let i = 0; i < dates.length; i++) {
          const hi = highsC[i];
          const tempMaxF = hi != null ? cToF(hi) : null;

          // Only fill weather/air columns. smoke_present is intentionally omitted
          // so an existing (previously detected) value is preserved on conflict.
          await supabase.from("daily_conditions").upsert(
            {
              place_id: p.id,
              date: dates[i],
              temp_max_f: tempMaxF,
              pm25: pm25max?.[i] ?? null,
              us_aqi: aqiMax?.[i] ?? null,
            },
            { onConflict: "place_id,date" }
          );
        }

        // Record today's smoke presence from the latest NOAA polygons.
        const smokePresent = await getSmokePresent(p.lat, p.lng);
        if (smokePresent !== null) {
          await supabase.from("daily_conditions").upsert(
            { place_id: p.id, date: end, smoke_present: smokePresent },
            { onConflict: "place_id,date" }
          );
        }

        written++;
      } catch {
        errored++;
      }
    }

    // Always 200: partial/empty data is normal (a source may be briefly down),
    // and this is also called client-side after a save. The counts tell the story.
    return NextResponse.json({
      ok: true,
      start,
      end,
      places: places?.length ?? 0,
      written,
      skipped,
      errored,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}