import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// EPA Facility Registry Service (FRS) radial search. Public domain (US gov).
// Docs: https://www.epa.gov/frs/frs-rest-services
// Facilities are queried on demand by location rather than bulk-stored, since
// the national dataset is in the millions and FRS is designed for radial reads.
//
// Note: EPA moved this service from ofmpub.epa.gov to frs-public.epa.gov/ords
// (the old host now 302-redirects). The service also rejects searches that
// would match too many facilities with a "Process Limit would be exceeded"
// error (HTTP 200, but Results.Error) — common in data-center-dense areas — so
// we shrink the radius and retry until it succeeds.
const FRS_BASE =
  "https://frs-public.epa.gov/ords/frs_public2/frs_rest_services.get_facilities";

const MAX_RADIUS_MILES = 25;
const MIN_RADIUS_MILES = 2;
const MAX_RESULTS = 2000;

type FrsFacility = {
  RegistryId?: string | number;
  FacilityName?: string;
  Latitude83?: string | number | null;
  Longitude83?: string | number | null;
};

type NormalizedFacility = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  source: string;
};

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = toNumber(searchParams.get("lat"));
  const lng = toNumber(searchParams.get("lng"));
  const radius = Math.min(
    toNumber(searchParams.get("radius")) ?? 10,
    MAX_RADIUS_MILES
  );

  if (lat == null || lng == null) {
    return NextResponse.json(
      { ok: false, error: "lat and lng query params are required" },
      { status: 400 }
    );
  }

  try {
    // EPA rejects over-broad searches ("Process Limit would be exceeded").
    // Start at the requested radius and halve down to MIN_RADIUS_MILES so dense
    // areas still return the closest facilities rather than nothing.
    let effectiveRadius = radius;
    let list: FrsFacility[] | null = null;

    while (effectiveRadius >= MIN_RADIUS_MILES) {
      const url =
        `${FRS_BASE}?latitude83=${lat}&longitude83=${lng}` +
        `&search_radius=${effectiveRadius}&output=JSON`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`FRS request failed (${res.status})`);

      const data = await res.json();
      // The service returns errors in-band with a 200 status.
      if (data?.Results?.Error) {
        const msg = String(data.Results.Error.ErrorMessage ?? "");
        if (/process limit/i.test(msg) && effectiveRadius > MIN_RADIUS_MILES) {
          effectiveRadius = Math.max(MIN_RADIUS_MILES, Math.floor(effectiveRadius / 2));
          continue;
        }
        // A non-retryable error, or we're already at the floor.
        throw new Error(msg || "FRS returned an error");
      }

      const raw = data?.Results?.FRSFacility ?? [];
      list = Array.isArray(raw) ? raw : [raw];
      break;
    }

    const facilities: NormalizedFacility[] = (list ?? [])
      .map((f) => {
        const fLat = toNumber(f.Latitude83);
        const fLng = toNumber(f.Longitude83);
        if (fLat == null || fLng == null) return null;
        return {
          id: String(f.RegistryId ?? `${fLat},${fLng}`),
          name: f.FacilityName?.trim() || "EPA facility",
          lat: fLat,
          lng: fLng,
          source: "EPA FRS",
        };
      })
      .filter((f): f is NormalizedFacility => f !== null)
      .slice(0, MAX_RESULTS);

    return NextResponse.json({ ok: true, facilities, effectiveRadius });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
