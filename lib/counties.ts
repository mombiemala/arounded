import { supabase } from "@/lib/supabaseClient";

// Per-county data-center aggregates, newest-heaviest first. Backed by the
// county_data_center_stats() SQL function so the grouping happens in Postgres.
export type CountyStat = {
  state: string;
  county: string;
  county_fips: string | null;
  total: number;
  proposed: number;
  construction: number;
  operating: number;
  avg_lat: number | null;
  avg_lng: number | null;
  slug: string;
};

// "Loudoun County" + "VA" -> "loudoun-county-va". Stable, lowercase, URL-safe.
export function countySlug(state: string, county: string): string {
  return `${county} ${state}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type RawStat = Omit<CountyStat, "slug">;

export async function getCountyStats(): Promise<CountyStat[]> {
  const { data, error } = await supabase.rpc("county_data_center_stats");
  if (error || !data) return [];
  return (data as RawStat[]).map((r) => ({
    ...r,
    total: Number(r.total),
    proposed: Number(r.proposed),
    construction: Number(r.construction),
    operating: Number(r.operating),
    slug: countySlug(r.state, r.county),
  }));
}

export async function getCountyBySlug(slug: string): Promise<CountyStat | null> {
  const all = await getCountyStats();
  return all.find((c) => c.slug === slug) ?? null;
}

// Per-county capacity (MW) + footprint (sq ft) aggregates, keyed by slug.
// Sourced facts summed across the sites that report them (cancelled excluded),
// backed by the county_data_center_capacity() SQL function.
export type CountyCapacity = {
  total_mw: number;
  mw_sites: number;
  total_sqft: number;
  sqft_sites: number;
};

type RawCapacity = CountyCapacity & { state: string; county: string };

export async function getCountyCapacity(): Promise<Map<string, CountyCapacity>> {
  const map = new Map<string, CountyCapacity>();
  const { data, error } = await supabase.rpc("county_data_center_capacity");
  if (error || !data) return map;
  for (const r of data as RawCapacity[]) {
    map.set(countySlug(r.state, r.county), {
      total_mw: Number(r.total_mw) || 0,
      mw_sites: Number(r.mw_sites) || 0,
      total_sqft: Number(r.total_sqft) || 0,
      sqft_sites: Number(r.sqft_sites) || 0,
    });
  }
  return map;
}

const STATUS_LABEL: Record<string, string> = {
  operational: "Operating",
  proposed: "Proposed",
  construction: "Under construction",
  expanding: "Expanding",
  cancelled: "Cancelled",
};

// A stable rank so listings read proposed → construction → operating → other.
const STATUS_RANK: Record<string, number> = {
  proposed: 0,
  construction: 1,
  expanding: 2,
  operational: 3,
  cancelled: 5,
};

export function statusLabel(status: string | null): string {
  return (status && STATUS_LABEL[status]) || "Unknown";
}

export type CountyFacility = {
  id: string;
  name: string | null;
  status: string | null;
  capacity_mw: number | null;
  size_sqft: number | null;
};

export async function getCountyFacilities(state: string, county: string): Promise<CountyFacility[]> {
  const { data, error } = await supabase
    .from("data_centers")
    .select("id,name,status,capacity_mw,size_sqft")
    .eq("state", state)
    .eq("county", county)
    .limit(500);
  if (error || !data) return [];
  return (data as CountyFacility[]).sort((a, b) => {
    const ra = STATUS_RANK[a.status ?? ""] ?? 4;
    const rb = STATUS_RANK[b.status ?? ""] ?? 4;
    if (ra !== rb) return ra - rb;
    return (a.name ?? "").localeCompare(b.name ?? "");
  });
}
