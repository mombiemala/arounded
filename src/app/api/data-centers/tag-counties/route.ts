import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cronUnauthorized } from "@/lib/cronAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type Row = { id: string; lat: number | null; lng: number | null };

// Reverse-geocode a point to its U.S. county via the FCC's free Census Area
// API (no key). Returns null on failure so one bad point never blocks the rest.
async function fccCounty(lat: number, lng: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(
        `https://geo.fcc.gov/api/census/area?lat=${lat}&lon=${lng}&censusYear=2020&format=json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!r.ok) throw new Error(`http ${r.status}`);
      const j = await r.json();
      const res = j?.results?.[0];
      if (!res?.county_name) return null;
      return {
        county: String(res.county_name),
        state: res.state_code ? String(res.state_code) : null,
        county_fips: res.county_fips ? String(res.county_fips) : null,
      };
    } catch {
      await new Promise((s) => setTimeout(s, 300 * (attempt + 1)));
    }
  }
  return null;
}

// Tag up to `limit` not-yet-tagged data centers per run (keeps within the cron
// time budget). Runs daily after the FracTracker refresh so new sites get a
// county; the backlog drains over a few runs.
export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 300, 1), 500);

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("data_centers")
      .select("id,lat,lng")
      .is("county", null)
      .not("lat", "is", null)
      .not("lng", "is", null)
      .limit(limit);
    if (error) throw error;

    const rows = (data ?? []) as Row[];
    if (rows.length === 0) return NextResponse.json({ ok: true, tagged: 0, remaining: 0 });

    let tagged = 0;
    // Modest concurrency to stay friendly to the FCC endpoint.
    const CONC = 8;
    let i = 0;
    async function worker() {
      while (i < rows.length) {
        const row = rows[i++];
        if (row.lat == null || row.lng == null) continue;
        const g = await fccCounty(row.lat, row.lng);
        if (g) {
          const { error: upErr } = await supabase
            .from("data_centers")
            .update({ county: g.county, state: g.state, county_fips: g.county_fips })
            .eq("id", row.id);
          if (!upErr) tagged++;
        }
      }
    }
    await Promise.all(Array.from({ length: CONC }, worker));

    const { count: remaining } = await supabase
      .from("data_centers")
      .select("id", { count: "exact", head: true })
      .is("county", null)
      .not("lat", "is", null)
      .not("lng", "is", null);

    return NextResponse.json({ ok: true, tagged, remaining: remaining ?? 0 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
