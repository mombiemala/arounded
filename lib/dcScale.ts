// Formatting + a transparent water estimate for data-center scale.
//
// Capacity (MW) and footprint (sq ft) are SOURCED FACTS (from FracTracker's
// notes), shown as-is. Water use is NOT in the source and is never stored as a
// fact: it scales with power but varies ~10x with cooling design, so we show
// only an order-of-magnitude range, clearly labeled, derived from capacity.

export function fmtMw(mw: number | null | undefined): string | null {
  if (mw == null || !(mw > 0)) return null;
  if (mw >= 1000) return `${(mw / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} GW`;
  return `${Math.round(mw).toLocaleString()} MW`;
}

export function fmtSqft(sqft: number | null | undefined): string | null {
  if (sqft == null || !(sqft > 0)) return null;
  if (sqft >= 1_000_000_000) return `${(sqft / 1_000_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })}B sq ft`;
  if (sqft >= 1_000_000) return `${(sqft / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })}M sq ft`;
  return `${Math.round(sqft).toLocaleString()} sq ft`;
}

// Basis: ~0.5–1.8 L of direct (on-site) water per kWh. Siddik, Shehabi &
// Marston (2021) estimate a U.S. average near 1.8 L/kWh for evaporatively
// cooled sites; closed-loop/air-cooled designs use far less. At continuous
// load, 1 MW·yr = 8,760,000 kWh, so per MW: 4.38M–15.8M L = 1.16M–4.17M gal.
const GAL_PER_MW_LOW = 1.16e6;
const GAL_PER_MW_HIGH = 4.17e6;

function fmtGal(g: number): string {
  if (g >= 1e9) return `${(g / 1e9).toLocaleString(undefined, { maximumFractionDigits: 1 })}B`;
  if (g >= 1e6) return `${(g / 1e6).toLocaleString(undefined, { maximumFractionDigits: 0 })}M`;
  return `${Math.round(g).toLocaleString()}`;
}

// Returns a labeled range string, or null when there's no capacity to estimate from.
export function estWaterRange(totalMw: number | null | undefined): string | null {
  if (totalMw == null || !(totalMw > 0)) return null;
  return `~${fmtGal(totalMw * GAL_PER_MW_LOW)}–${fmtGal(totalMw * GAL_PER_MW_HIGH)} gal/year`;
}
