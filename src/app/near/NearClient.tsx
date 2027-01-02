"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import { supabase } from "@/lib/supabaseClient";
import { createBrowserClient } from "@/lib/supabaseBrowser";
import { useAuth } from "@/lib/useAuth";
import {
  geocodeForward,
  fetchAirQuality,
  aqiCategory,
  type PlaceHit,
  type Air,
} from "@/lib/conditions";
import {
  eventTarget,
  formatEventDate,
  countdownLabel,
  daysUntil,
  EVENT_TYPE_LABEL,
  type CivicEvent,
} from "@/lib/civicEvents";
import { categoryLabel } from "@/lib/impactReports";
import { fmtMw } from "@/lib/dcScale";

const RADII = [3, 5, 10] as const;
const DEFAULT_RADIUS = 5;
const DECISIONS_RADIUS = 25;

const STATUS = {
  proposed: { label: "Proposed", color: "#ecab3f" },
  construction: { label: "Under construction", color: "#cf7d4a" },
  operational: { label: "Operating", color: "#b7a582" },
} as const;

type DCounts = {
  total: number; proposed: number; construction: number; operating: number;
  mw: number; mwSites: number; sqft: number; sqftSites: number;
};

async function dataCentersNear(lat: number, lng: number, radius: number): Promise<DCounts | null> {
  const latD = radius / 69;
  const lngD = radius / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const { data, error } = await supabase
    .from("data_centers")
    .select("status,capacity_mw,size_sqft")
    .gte("lat", lat - latD)
    .lte("lat", lat + latD)
    .gte("lng", lng - lngD)
    .lte("lng", lng + lngD);
  if (error || !data) return null;
  const c: DCounts = { total: data.length, proposed: 0, construction: 0, operating: 0, mw: 0, mwSites: 0, sqft: 0, sqftSites: 0 };
  for (const r of data as { status: string; capacity_mw: number | null; size_sqft: number | null }[]) {
    if (r.status === "proposed") c.proposed++;
    else if (r.status === "construction" || r.status === "expanding") c.construction++;
    else if (r.status === "operational") c.operating++;
    // Capacity/footprint are sourced facts; sum across reporting sites, skip cancelled.
    if (r.status !== "cancelled") {
      if (r.capacity_mw && r.capacity_mw > 0) { c.mw += r.capacity_mw; c.mwSites++; }
      if (r.size_sqft && r.size_sqft > 0) { c.sqft += r.size_sqft; c.sqftSites++; }
    }
  }
  return c;
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(url);
    if (!res.ok) return {};
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

type Generators = { sites: number; units: number; no2: number };
type Grid = { substations: number; proposedSubstations: number; proposedProjects: string[] };

function fmtSqft(sf: number): string | undefined {
  if (!sf || sf <= 0) return undefined;
  if (sf >= 1_000_000) return `${(sf / 1_000_000).toFixed(1)}M sq ft`;
  return `${Math.round(sf / 1000).toLocaleString()}K sq ft`;
}

function encodePlace(p: PlaceHit): string {
  return `${p.center[1].toFixed(4)},${p.center[0].toFixed(4)},${encodeURIComponent(p.place_name)}`;
}
function decodePlace(v: string | null): PlaceHit | null {
  if (!v) return null;
  const parts = v.split(",");
  const lat = parseFloat(parts[0]);
  const lng = parseFloat(parts[1]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  const name = parts.slice(2).join(",");
  return { id: `url-${lat},${lng}`, place_name: name ? decodeURIComponent(name) : `${lat.toFixed(3)}, ${lng.toFixed(3)}`, center: [lng, lat] };
}

function Search({ onSelect }: { onSelect: (p: PlaceHit) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceHit[]>([]);
  useEffect(() => {
    const q = query.trim();
    const t = setTimeout(async () => {
      if (q.length < 3) {
        setResults([]);
        return;
      }
      try {
        setResults(await geocodeForward(q));
      } catch {
        setResults([]);
      }
    }, q.length < 3 ? 0 : 250);
    return () => clearTimeout(t);
  }, [query]);
  return (
    <div className="relative max-w-md">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && results[0] && onSelect(results[0])}
        placeholder="Enter an address, city, or ZIP"
        aria-label="Address"
        className="w-full rounded-lg border border-line bg-hover px-3 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-brand/60 transition-colors"
      />
      {results.length > 0 && (
        <div className="absolute z-10 mt-1 w-full rounded-lg border border-line overflow-hidden bg-ground shadow-lg">
          {results.slice(0, 5).map((r) => (
            <button key={r.id} onClick={() => onSelect(r)} className="w-full text-left px-3 py-2 text-sm hover:bg-surface-2 border-b border-line last:border-b-0">
              {r.place_name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StatTile({ value, label, sub, color }: { value: string; label: string; sub?: string; color?: string }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="text-3xl font-bold tabular-nums leading-none" style={color ? { color } : undefined}>{value}</div>
      <div className="text-xs font-medium mt-2">{label}</div>
      {sub && <div className="text-[11px] opacity-70 mt-0.5 leading-snug">{sub}</div>}
    </div>
  );
}

function NearInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const [place, setPlace] = useState<PlaceHit | null>(() => decodePlace(params.get("a")));
  const [radius, setRadius] = useState<number>(() => {
    const r = parseInt(params.get("r") ?? "", 10);
    return (RADII as readonly number[]).includes(r) ? r : DEFAULT_RADIUS;
  });

  const [dc, setDc] = useState<DCounts | null>(null);
  const [air, setAir] = useState<Air | null>(null);
  const [events, setEvents] = useState<CivicEvent[]>([]);
  const [gen, setGen] = useState<Generators | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [reports, setReports] = useState<{ count: number; top: string | null }>({ count: 0, top: null });
  const [county, setCounty] = useState<{ existing: number; proposed: number; existingSf: number; proposedSf: number; acres: number } | null>(null);
  const [pwc, setPwc] = useState<{ built: number; vacant: number; acres: number; inOverlay: boolean } | null>(null);
  const [fairfax, setFairfax] = useState<{ districts: number } | null>(null);
  const [extras, setExtras] = useState<{ facilities: number; plants: number } | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [subOpen, setSubOpen] = useState(false);
  const [subEmail, setSubEmail] = useState("");
  const [subStatus, setSubStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [subErr, setSubErr] = useState<string | null>(null);

  const placeKey = place ? `${place.center[0]},${place.center[1]},${radius}` : null;
  const loading = placeKey != null && loadedKey !== placeKey;

  const pushUrl = (p: PlaceHit, r: number) => {
    router.replace(`/near?a=${encodePlace(p)}&r=${r}`, { scroll: false });
  };

  const select = (p: PlaceHit) => {
    setPlace(p);
    setSaved(false);
    setSaveErr(null);
    setSubOpen(false);
    setSubStatus("idle");
    setSubErr(null);
    pushUrl(p, radius);
  };

  const subscribeEmail = async () => {
    if (!place) return;
    const email = subEmail.trim();
    if (!email) {
      setSubErr("Enter your email.");
      return;
    }
    setSubStatus("sending");
    setSubErr(null);
    try {
      const label = (place.place_name.split(",")[0] || place.place_name).slice(0, 80);
      const res = await fetch("/api/place-subscriptions/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          label,
          lat: place.center[1],
          lng: place.center[0],
          radius,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || "Couldn’t subscribe. Try again.");
      }
      setSubStatus("sent");
    } catch (e) {
      setSubStatus("error");
      setSubErr(e instanceof Error ? e.message : "Couldn’t subscribe. Try again.");
    }
  };

  const savePlace = async () => {
    if (!user || !place) return;
    setSaving(true);
    setSaveErr(null);
    try {
      const client = createBrowserClient();
      const label = (place.place_name.split(",")[0] || place.place_name).slice(0, 60);
      const { error } = await client.from("saved_places").upsert(
        { user_id: user.id, label, name: place.place_name, lat: place.center[1], lng: place.center[0] },
        { onConflict: "user_id,label" }
      );
      if (error) throw error;
      setSaved(true);
      fetch("/api/conditions/daily-log").catch(() => {});
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : "Couldn’t save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!place) return;
    let cancelled = false;
    const [lng, lat] = place.center;
    const q = `lat=${lat}&lng=${lng}&radius=${radius}`;
    (async () => {
      const [d, a, evRes, apRes, subRes, psubRes, plRes, facRes, ppRes, repRes, cdcRes, pdcRes, pzRes, fzRes] = await Promise.all([
        dataCentersNear(lat, lng, radius),
        fetchAirQuality(lat, lng).catch(() => null),
        getJson(`/api/civic-events/nearby?lat=${lat}&lng=${lng}&radius=${DECISIONS_RADIUS}`),
        getJson(`/api/air-permits/nearby?${q}`),
        getJson(`/api/substations/nearby?${q}`),
        getJson(`/api/proposed-substations/nearby?${q}`),
        getJson(`/api/proposed-lines/nearby?${q}`),
        getJson(`/api/facilities/nearby?${q}`),
        getJson(`/api/power-plants/nearby?${q}`),
        getJson(`/api/impact-reports/nearby?${q}`),
        getJson(`/api/county-data-centers/nearby?${q}`),
        getJson(`/api/pwc-data-centers/nearby?${q}`),
        getJson(`/api/pwc-zoning/nearby?${q}`),
        getJson(`/api/fairfax-zoning/nearby?${q}`),
      ]);
      if (cancelled) return;
      setDc(d);
      setAir(a);

      const permits = (apRes.airPermits ?? []) as { generators?: number | null; no2?: number | null }[];
      setGen({
        sites: permits.length,
        units: permits.reduce((s, p) => s + (p.generators ?? 0), 0),
        no2: permits.reduce((s, p) => s + (p.no2 ?? 0), 0),
      });

      const subs = (subRes.substations ?? []) as unknown[];
      const psubs = (psubRes.proposedSubstations ?? []) as unknown[];
      const lineFeatures = ((plRes.lines as { features?: { properties?: { project?: string } }[] } | undefined)?.features ?? []);
      const projects = Array.from(new Set(lineFeatures.map((f) => f.properties?.project).filter((x): x is string => !!x)));
      setGrid({ substations: subs.length, proposedSubstations: psubs.length, proposedProjects: projects });

      setExtras({
        facilities: ((facRes.facilities ?? []) as unknown[]).length,
        plants: ((ppRes.plants ?? []) as unknown[]).length,
      });

      const repRows = (repRes.reports ?? []) as { category?: string }[];
      const counts = new Map<string, number>();
      for (const r of repRows) if (r.category) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
      const top = [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
      setReports({ count: repRows.length, top });

      const countyFeats = ((cdcRes.parcels as { features?: { properties?: { category?: string; sqft?: number | null; acres?: number | null } }[] } | undefined)?.features ?? []);
      if (countyFeats.length > 0) {
        let existing = 0, proposed = 0, existingSf = 0, proposedSf = 0, acres = 0;
        for (const f of countyFeats) {
          const p = f.properties ?? {};
          acres += p.acres ?? 0;
          if (p.category === "Proposed") { proposed++; proposedSf += p.sqft ?? 0; }
          else { existing++; existingSf += p.sqft ?? 0; }
        }
        setCounty({ existing, proposed, existingSf, proposedSf, acres });
      } else {
        setCounty(null);
      }

      // Prince William County official data-center parcels + opportunity-zone overlay
      const pwcFeats = ((pdcRes.dataCenters as { features?: { properties?: { acres?: number | null } }[] } | undefined)?.features ?? []);
      const inOverlay = (((pzRes.zones as { features?: unknown[] } | undefined)?.features ?? []).length > 0);
      if (pwcFeats.length > 0 || inOverlay) {
        let pwcAcres = 0;
        for (const f of pwcFeats) pwcAcres += f.properties?.acres ?? 0;
        setPwc({
          built: (pdcRes.built as number) ?? 0,
          vacant: (pdcRes.vacant as number) ?? 0,
          acres: pwcAcres,
          inOverlay,
        });
      } else {
        setPwc(null);
      }

      // Fairfax County I-5/I-6 by-right data-center districts
      const ffxFeats = (((fzRes.zones as { features?: unknown[] } | undefined)?.features ?? []));
      setFairfax(ffxFeats.length > 0 ? { districts: ffxFeats.length } : null);

      const up = (((evRes.events ?? []) as CivicEvent[]))
        .filter((e) => (daysUntil(eventTarget(e)) ?? 0) >= 0)
        .sort((x, y) => new Date(eventTarget(x) ?? 0).getTime() - new Date(eventTarget(y) ?? 0).getTime())
        .slice(0, 4);
      setEvents(up);
      setLoadedKey(`${lng},${lat},${radius}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [place, radius]);

  const aqi = useMemo(() => (air?.usAqi != null ? aqiCategory(air.usAqi) : null), [air]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const changeRadius = (r: number) => {
    setRadius(r);
    if (place) pushUrl(place, r);
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <div className="print:hidden">
        <Navigation />
      </div>
      <section className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 print:py-6">
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3 print:hidden">
          What&apos;s around this address
        </div>
        <h1 className="text-4xl sm:text-5xl font-black uppercase tracking-tight leading-[0.9] mb-3 print:hidden">
          The facts around a place — not a risk score
        </h1>
        <p className="opacity-75 leading-relaxed mb-8 max-w-xl print:hidden">
          A sourced snapshot of what&apos;s physically near an address and what&apos;s <em>proposed</em>{" "}
          next door — data centers, the power grid, backup-generator emissions, air, and pending
          decisions. Share it with a neighbor, an agent, or your group.
        </p>

        {!place ? (
          <Search onSelect={select} />
        ) : (
          <div className="rounded-xl border-2 border-ink overflow-hidden">
            {/* Card header */}
            <div className="p-6 border-b border-line flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-lg font-semibold truncate">{place.place_name}</div>
                <div className="text-xs opacity-70 mt-1">
                  Within {radius} mile{radius === 1 ? "" : "s"} · {new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 print:hidden">
                <button onClick={() => window.print()} className="text-xs px-3 py-1.5 rounded-lg border border-line hover:border-brand/50 hover:text-brand transition-colors">
                  Print
                </button>
                <button onClick={share} className="text-xs px-3 py-1.5 rounded-lg border border-line hover:border-brand/50 hover:text-brand transition-colors">
                  {copied ? "Copied!" : "Share"}
                </button>
              </div>
            </div>

            {/* Radius selector */}
            <div className="px-6 py-3 border-b border-line flex items-center gap-2 print:hidden">
              <span className="text-xs opacity-70 mr-1">Radius</span>
              {RADII.map((r) => (
                <button
                  key={r}
                  onClick={() => changeRadius(r)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    radius === r ? "border-brand bg-brand/10 text-brand" : "border-line hover:border-line/80"
                  }`}
                >
                  {r} mi
                </button>
              ))}
            </div>

            {loading ? (
              <div className="p-6 text-sm opacity-60">Gathering what&apos;s nearby…</div>
            ) : (
              <div className="divide-y divide-line">
                {/* Data centers */}
                <div className="p-6">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Data centers</div>
                  {dc == null ? (
                    <div className="text-sm opacity-70">Couldn&apos;t load right now.</div>
                  ) : dc.total === 0 ? (
                    <div className="text-sm opacity-70">None tracked within {radius} miles.</div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-3">
                        <StatTile value={String(dc.proposed)} label="Proposed" sub="could still be stopped" color={STATUS.proposed.color} />
                        <StatTile value={String(dc.construction)} label="Under construction" color={STATUS.construction.color} />
                        <StatTile value={String(dc.operating)} label="Operating" color={STATUS.operational.color} />
                      </div>
                      {(dc.mw > 0 || dc.sqft > 0) && (
                        <p className="text-[11px] opacity-60 mt-3 leading-relaxed tabular-nums">
                          {[
                            fmtMw(dc.mw) ? `${fmtMw(dc.mw)} power capacity` : null,
                            fmtSqft(dc.sqft) ? `${fmtSqft(dc.sqft)} footprint` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}{" "}
                          reported nearby, across {Math.max(dc.mwSites, dc.sqftSites)} of {dc.total} site
                          {dc.total === 1 ? "" : "s"} — a floor, not a full count.
                        </p>
                      )}
                    </>
                  )}
                </div>

                {/* Loudoun County official parcels */}
                {county && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Loudoun County (official)</div>
                    <div className="grid grid-cols-3 gap-3">
                      <StatTile value={String(county.existing)} label="Existing parcels" sub={fmtSqft(county.existingSf)} color="#e0a43f" />
                      <StatTile value={String(county.proposed)} label="Proposed parcels" sub={fmtSqft(county.proposedSf)} color="#e64980" />
                      <StatTile value={Math.round(county.acres).toLocaleString()} label="Acres" sub="data-center land" />
                    </div>
                    <p className="text-[11px] opacity-50 mt-3 leading-relaxed">
                      Loudoun County&apos;s official parcel data (updated ~every 6 months).{" "}
                      <Link href={`/map?lat=${place.center[1]}&lng=${place.center[0]}&layers=countydc`} className="text-brand/90 hover:text-brand underline underline-offset-2">See the parcels</Link>.
                    </p>
                  </div>
                )}

                {/* Prince William County official parcels + overlay */}
                {pwc && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Prince William County (official)</div>
                    <div className="grid grid-cols-3 gap-3">
                      <StatTile value={String(pwc.built)} label="In data-center use" sub="county-classified parcels" color="#e0a43f" />
                      <StatTile value={String(pwc.vacant)} label="Vacant / designated" sub="land held for it" color="#e64980" />
                      <StatTile value={Math.round(pwc.acres).toLocaleString()} label="Acres" sub="data-center parcels" />
                    </div>
                    {pwc.inOverlay && (
                      <p className="text-[11px] mt-3 leading-relaxed text-flame-ink/90">
                        This radius overlaps the county&apos;s <span className="font-semibold">Data Center Opportunity Zone Overlay</span> — where data centers are encouraged by right.
                      </p>
                    )}
                    <p className="text-[11px] opacity-50 mt-2 leading-relaxed">
                      Prince William County parcel use classification.{" "}
                      <Link href={`/map?lat=${place.center[1]}&lng=${place.center[0]}&layers=pwcdc,pwczoning`} className="text-brand/90 hover:text-brand underline underline-offset-2">See the parcels</Link>.
                    </p>
                  </div>
                )}

                {/* Fairfax County by-right districts */}
                {fairfax && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Fairfax County (official)</div>
                    <p className="text-sm leading-relaxed">
                      <span className="font-semibold">{fairfax.districts}</span> industrial district{fairfax.districts === 1 ? "" : "s"} (I-5 / I-6) within {radius} mi where a data center is allowed <span className="font-medium">by right</span>, with no public hearing.
                    </p>
                    <p className="text-[11px] opacity-50 mt-3 leading-relaxed">
                      Fairfax&apos;s by-right data-center zones (Sept 2024 ordinance).{" "}
                      <Link href={`/map?lat=${place.center[1]}&lng=${place.center[0]}&layers=ffxzoning`} className="text-brand/90 hover:text-brand underline underline-offset-2">See the districts</Link>.
                    </p>
                  </div>
                )}

                {/* Backup-generator emissions */}
                {gen && gen.sites > 0 && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Backup diesel generators</div>
                    <div className="grid grid-cols-3 gap-3">
                      <StatTile value={gen.units.toLocaleString()} label="Permitted generators" sub={`across ${gen.sites} site${gen.sites === 1 ? "" : "s"}`} color="#e8590c" />
                      <StatTile value={`${Math.round(gen.no2).toLocaleString()}`} label="Permitted NO₂" sub="tons / year" color="#e8590c" />
                      <StatTile value={gen.sites.toLocaleString()} label="Permitted sites" sub="DEQ air permits" />
                    </div>
                    <p className="text-[11px] opacity-50 mt-3 leading-snug">
                      Diesel backup fleets at data centers. Permitted maximums from Virginia DEQ air permits (via PEC) — actual run-hours are lower.
                    </p>
                  </div>
                )}

                {/* Power grid */}
                {grid && (grid.substations > 0 || grid.proposedSubstations > 0 || grid.proposedProjects.length > 0) && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Power grid</div>
                    <div className="grid grid-cols-3 gap-3">
                      <StatTile value={String(grid.substations)} label="Substations" sub="existing" color="#b197d6" />
                      <StatTile value={String(grid.proposedSubstations)} label="Proposed substations" color="#f06595" />
                      <StatTile value={String(grid.proposedProjects.length)} label="Proposed power lines" sub="transmission projects" color="#e64980" />
                    </div>
                    {grid.proposedProjects.length > 0 && (
                      <p className="text-[11px] opacity-70 mt-3 leading-snug">
                        {grid.proposedProjects.slice(0, 4).join(" · ")}
                      </p>
                    )}
                  </div>
                )}

                {/* Air now */}
                <div className="p-6">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Air quality now</div>
                  {aqi ? (
                    <div className="flex items-center gap-2.5 text-sm">
                      <span className="inline-block w-3 h-3 rounded-full" style={{ background: aqi.color }} />
                      <span className="font-semibold">AQI {Math.round(air!.usAqi!)}</span>
                      <span className="opacity-60">{aqi.label}</span>
                    </div>
                  ) : (
                    <div className="text-sm opacity-70">Not available right now.</div>
                  )}
                </div>

                {/* Also nearby */}
                {extras && (extras.facilities > 0 || extras.plants > 0) && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Also within {radius} mi</div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm opacity-80">
                      {extras.facilities > 0 && <span>{extras.facilities} EPA-tracked facilit{extras.facilities === 1 ? "y" : "ies"}</span>}
                      {extras.plants > 0 && <span>{extras.plants} power plant{extras.plants === 1 ? "" : "s"}</span>}
                    </div>
                  </div>
                )}

                {/* Resident reports */}
                <div className="p-6">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Resident reports</div>
                  {reports.count > 0 ? (
                    <p className="text-sm leading-relaxed">
                      <span className="font-semibold">{reports.count}</span> neighbor{reports.count === 1 ? " has" : "s have"} reported impacts within {radius} mi
                      {reports.top ? <> — most often <span className="font-medium">{categoryLabel(reports.top).toLowerCase()}</span></> : null}.{" "}
                      <Link href={`/map?lat=${place.center[1]}&lng=${place.center[0]}&layers=datacenters,reports`} className="text-brand/90 hover:text-brand underline underline-offset-2">See them on the map</Link>.
                    </p>
                  ) : (
                    <p className="text-sm opacity-70">
                      No resident reports here yet. <Link href="/report" className="text-brand/90 hover:text-brand underline underline-offset-2">Be the first to add one</Link> — noise, air, light, traffic, or health.
                    </p>
                  )}
                </div>

                {/* Upcoming decisions */}
                {events.length > 0 && (
                  <div className="p-6">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">Pending decisions</div>
                    <ul className="space-y-2.5">
                      {events.map((e) => {
                        const t = eventTarget(e);
                        return (
                          <li key={e.id} className="text-sm">
                            <span className="font-medium">{e.title}</span>
                            <span className="opacity-60"> · {EVENT_TYPE_LABEL[e.event_type] ?? e.event_type} · {formatEventDate(t)}{countdownLabel(t) ? ` (${countdownLabel(t)})` : ""}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* Sources / CTA */}
                <div className="p-6 bg-brand/[0.04]">
                  <p className="text-xs opacity-60 leading-relaxed">
                    Sources: data centers via <a href="https://www.fractracker.org/data-centers/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">FracTracker</a>;
                    grid via <a href="https://hifld-geoplatform.hub.arcgis.com/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">HIFLD</a> &amp; <a href="https://www.pecva.org/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">PEC</a>;
                    generator permits via <a href="https://www.deq.virginia.gov/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">Virginia DEQ</a>;
                    county parcels &amp; zoning via Loudoun, Prince William &amp; Fairfax County GIS;
                    air via <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">Open-Meteo</a>;
                    hearings community- and admin-sourced. The actual, named facts around this address — not a predictive risk score.
                  </p>
                  <div className="flex flex-wrap gap-3 mt-4 print:hidden">
                    <Link href={`/map?lat=${place.center[1]}&lng=${place.center[0]}`} className="px-4 py-2 rounded-lg bg-brand text-brand-ink text-sm font-medium hover:bg-brand-strong transition-colors">
                      Explore on the map
                    </Link>
                    {user ? (
                      saved ? (
                        <span className="px-4 py-2 rounded-lg border-2 border-brand/50 text-brand text-sm font-medium">
                          Saved ✓ — we&apos;ll flag changes nearby
                        </span>
                      ) : (
                        <button onClick={savePlace} disabled={saving} className="px-4 py-2 rounded-lg border-2 border-ink text-sm font-medium hover:bg-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                          {saving ? "Saving…" : "Save & get alerts"}
                        </button>
                      )
                    ) : (
                      <Link href={`/login?next=${encodeURIComponent(`/near?a=${encodePlace(place)}&r=${radius}`)}`} className="px-4 py-2 rounded-lg border-2 border-ink text-sm font-medium hover:bg-hover transition-colors">
                        Sign in to save &amp; get alerts
                      </Link>
                    )}
                    <button onClick={() => { setPlace(null); setSaved(false); setSaveErr(null); router.replace("/near", { scroll: false }); }} className="px-4 py-2 rounded-lg border border-line text-sm hover:border-line transition-colors">
                      Check another address
                    </button>
                  </div>
                  {saveErr && <p className="text-xs text-red-400 mt-2">{saveErr}</p>}

                  <div className="mt-3 print:hidden">
                    {subStatus === "sent" ? (
                      <p className="text-xs text-brand leading-relaxed">
                        Check your inbox — we sent a link to confirm alerts for this address.
                        No account needed.
                      </p>
                    ) : subOpen ? (
                      <div>
                        <p className="text-xs opacity-60 mb-2">
                          We’ll email you when a data center is proposed or changes status, or a
                          local hearing or comment deadline comes up within {radius} miles. No account —
                          unsubscribe anytime.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            value={subEmail}
                            onChange={(e) => setSubEmail(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && subscribeEmail()}
                            placeholder="you@email.com"
                            aria-label="Email address for alerts"
                            className="flex-1 min-w-[12rem] rounded-lg border border-line bg-hover px-3 py-2 text-sm outline-none focus:border-brand/60"
                          />
                          <button
                            onClick={subscribeEmail}
                            disabled={subStatus === "sending"}
                            className="px-4 py-2 rounded-lg bg-brand text-brand-ink text-sm font-medium hover:bg-brand-strong transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {subStatus === "sending" ? "Sending…" : "Email me changes"}
                          </button>
                        </div>
                        {subErr && <p className="text-xs text-red-400 mt-2">{subErr}</p>}
                      </div>
                    ) : (
                      <button
                        onClick={() => setSubOpen(true)}
                        className="text-xs text-brand/90 hover:text-brand underline underline-offset-2"
                      >
                        Prefer email? Get alerts for this address without an account →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default function NearClient() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-ground" />}>
      <NearInner />
      <div className="print:hidden">
        <Footer />
      </div>
    </Suspense>
  );
}
