// Source health checks: ping every external data source the app depends on and
// classify it ok / empty / error. The app proxies ~15 county/federal feeds
// (ArcGIS, HIFLD, EPA, PEC, DEQ, Granicus) that can silently change an endpoint
// or view id, leaving the map quietly empty. This catches that before users do.

import { createClient } from "@supabase/supabase-js";
import { SOURCES } from "@/lib/ingest/sources";
import { parseRss } from "@/lib/ingest/granicus";

import { GET as facilities } from "@/src/app/api/facilities/nearby/route";
import { GET as powerPlants } from "@/src/app/api/power-plants/nearby/route";
import { GET as substations } from "@/src/app/api/substations/nearby/route";
import { GET as powerLines } from "@/src/app/api/power-lines/nearby/route";
import { GET as proposedLines } from "@/src/app/api/proposed-lines/nearby/route";
import { GET as proposedSubs } from "@/src/app/api/proposed-substations/nearby/route";
import { GET as airPermits } from "@/src/app/api/air-permits/nearby/route";
import { GET as countyDc } from "@/src/app/api/county-data-centers/nearby/route";
import { GET as countySubs } from "@/src/app/api/county-substations/nearby/route";
import { GET as dcZoning } from "@/src/app/api/dc-zoning/nearby/route";
import { GET as pwcDc } from "@/src/app/api/pwc-data-centers/nearby/route";
import { GET as pwcZoning } from "@/src/app/api/pwc-zoning/nearby/route";
import { GET as fairfaxZoning } from "@/src/app/api/fairfax-zoning/nearby/route";

export type HealthStatus = "ok" | "empty" | "error" | "stale";

export type SourceCheck = {
  key: string;
  label: string;
  group: string;
  status: HealthStatus;
  count: number | null;
  detail: string | null;
  ms: number;
};

type Handler = (req: Request) => Promise<Response>;

// Test points inside the three-county coverage area where each source should
// return data (so a 0 count means the feed broke, not that the area is empty).
const LOUDOUN = { lat: 39.03, lng: -77.49 }; // Ashburn — data-center dense
const PWC = { lat: 38.8, lng: -77.52 }; // Manassas / Innovation
const FAIRFAX = { lat: 38.88, lng: -77.44 }; // Chantilly / Westfields

// Pull a feature/row count out of whatever shape a nearby route returns.
function countOf(json: Record<string, unknown>): number {
  for (const k of ["facilities", "plants", "substations", "airPermits", "proposedSubstations", "parcels", "zones", "lines", "dataCenters"]) {
    const v = json[k];
    if (Array.isArray(v)) return v.length;
    if (v && typeof v === "object" && Array.isArray((v as { features?: unknown[] }).features)) {
      return (v as { features: unknown[] }).features.length;
    }
  }
  if (typeof json.built === "number") return (json.built as number) + ((json.vacant as number) ?? 0);
  return 0;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms)),
  ]);
}

type RouteSpec = {
  key: string;
  label: string;
  group: string;
  handler: Handler;
  at: { lat: number; lng: number };
  radius: number;
  expectData: boolean; // when true, a 0 count is treated as a likely break
};

const ROUTE_CHECKS: RouteSpec[] = [
  { key: "facilities", label: "EPA facilities", group: "Federal / regional", handler: facilities, at: LOUDOUN, radius: 10, expectData: true },
  { key: "power-plants", label: "Power plants (EIA/HIFLD)", group: "Federal / regional", handler: powerPlants, at: LOUDOUN, radius: 25, expectData: true },
  { key: "substations", label: "Substations (HIFLD)", group: "Power grid", handler: substations, at: LOUDOUN, radius: 10, expectData: true },
  { key: "power-lines", label: "Transmission lines (HIFLD)", group: "Power grid", handler: powerLines, at: LOUDOUN, radius: 10, expectData: true },
  { key: "proposed-lines", label: "Proposed lines (PEC)", group: "Power grid", handler: proposedLines, at: LOUDOUN, radius: 25, expectData: false },
  { key: "proposed-substations", label: "Proposed substations (PEC)", group: "Power grid", handler: proposedSubs, at: LOUDOUN, radius: 25, expectData: false },
  { key: "air-permits", label: "Diesel generator permits (DEQ)", group: "Power grid", handler: airPermits, at: LOUDOUN, radius: 10, expectData: true },
  { key: "county-data-centers", label: "Data centers (Loudoun)", group: "Loudoun County", handler: countyDc, at: LOUDOUN, radius: 10, expectData: true },
  { key: "county-substations", label: "Substations (Loudoun)", group: "Loudoun County", handler: countySubs, at: LOUDOUN, radius: 10, expectData: true },
  { key: "dc-zoning", label: "Data-center zoning (Loudoun)", group: "Loudoun County", handler: dcZoning, at: LOUDOUN, radius: 10, expectData: true },
  { key: "pwc-data-centers", label: "Data centers (Prince William)", group: "Prince William County", handler: pwcDc, at: PWC, radius: 10, expectData: true },
  { key: "pwc-zoning", label: "Data-center zoning (Prince William)", group: "Prince William County", handler: pwcZoning, at: PWC, radius: 10, expectData: true },
  { key: "fairfax-zoning", label: "Data-center zoning (Fairfax)", group: "Fairfax County", handler: fairfaxZoning, at: FAIRFAX, radius: 10, expectData: true },
];

async function runRouteCheck(spec: RouteSpec): Promise<SourceCheck> {
  const started = Date.now();
  const base = { key: spec.key, label: spec.label, group: spec.group };
  try {
    const url = `https://health.internal/x?lat=${spec.at.lat}&lng=${spec.at.lng}&radius=${spec.radius}`;
    const res = await withTimeout(spec.handler(new Request(url)), 15_000);
    const json = (await res.json()) as Record<string, unknown>;
    const ms = Date.now() - started;
    if (!res.ok || json.ok !== true) {
      return { ...base, status: "error", count: null, detail: `HTTP ${res.status}${json.error ? ` — ${String(json.error).slice(0, 120)}` : ""}`, ms };
    }
    const count = countOf(json);
    if (spec.expectData && count === 0) {
      return { ...base, status: "empty", count: 0, detail: "returned 0 where data is expected — the upstream feed may have changed", ms };
    }
    return { ...base, status: "ok", count, detail: null, ms };
  } catch (e) {
    return { ...base, status: "error", count: null, detail: e instanceof Error ? e.message : "check failed", ms: Date.now() - started };
  }
}

// Granicus agenda feed behind the decisions ingest (one per county).
type GranicusSource = (typeof SOURCES)[number];
async function runGranicusCheckOne(s: GranicusSource): Promise<SourceCheck> {
  const started = Date.now();
  const base = { key: `granicus-${s.slug}`, label: `Hearings feed (${s.name})`, group: "Decisions" };
  const url = `${s.granicus!.base}/ViewPublisherRSS.php?view_id=${s.granicus!.currentViewId}&mode=agendas`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12_000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "AroundedHealth/1.0" } });
    clearTimeout(t);
    const ms = Date.now() - started;
    if (!res.ok) return { ...base, status: "error", count: null, detail: `HTTP ${res.status}`, ms };
    const items = parseRss(await res.text());
    if (items.length === 0) return { ...base, status: "empty", count: 0, detail: "agenda feed returned no meetings", ms };
    return { ...base, status: "ok", count: items.length, detail: null, ms };
  } catch (e) {
    return { ...base, status: "error", count: null, detail: e instanceof Error ? e.message : "fetch failed", ms: Date.now() - started };
  }
}

// The one cached dataset: data_centers is refreshed by the daily cron. Stale =
// the refresh job stopped running or the FracTracker source broke.
async function runFreshnessCheck(): Promise<SourceCheck> {
  const started = Date.now();
  const base = { key: "data-centers-table", label: "Data centers table (FracTracker)", group: "Cached data" };
  try {
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const { data, error } = await admin.from("data_centers").select("last_seen").order("last_seen", { ascending: false }).limit(1).maybeSingle();
    const ms = Date.now() - started;
    if (error) return { ...base, status: "error", count: null, detail: error.message.slice(0, 140), ms };
    const last = (data as { last_seen?: string } | null)?.last_seen;
    if (!last) return { ...base, status: "empty", count: 0, detail: "table is empty", ms };
    const ageDays = Math.floor((Date.now() - new Date(last).getTime()) / 86_400_000);
    if (ageDays > 3) return { ...base, status: "stale", count: null, detail: `last refreshed ${ageDays} days ago (${last})`, ms };
    return { ...base, status: "ok", count: null, detail: `refreshed ${last}`, ms };
  } catch (e) {
    return { ...base, status: "error", count: null, detail: e instanceof Error ? e.message : "check failed", ms: Date.now() - started };
  }
}

// Run a check, and if it comes back unhealthy give it one immediate retry —
// most "down" blips from slow county/federal servers are a single transient
// timeout that succeeds on a second try. This suppresses the common flap at the
// source, before the streak gate in the sweep even sees it.
async function retryCheck(fn: () => Promise<SourceCheck>): Promise<SourceCheck> {
  const first = await fn();
  if (first.status === "ok") return first;
  const second = await fn();
  return second.status === "ok" ? second : first;
}

export async function runSourceChecks(): Promise<SourceCheck[]> {
  const granicusSources = SOURCES.filter((s) => s.granicus);
  const [routes, granicus, freshness] = await Promise.all([
    Promise.all(ROUTE_CHECKS.map((spec) => retryCheck(() => runRouteCheck(spec)))),
    Promise.all(granicusSources.map((s) => retryCheck(() => runGranicusCheckOne(s)))),
    runFreshnessCheck(),
  ]);
  return [...routes, freshness, ...granicus];
}

export function isUnhealthy(s: HealthStatus): boolean {
  return s !== "ok";
}
