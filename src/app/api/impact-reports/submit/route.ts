import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { serviceClient } from "@/lib/adminAuth";
import { isImpactCategory } from "@/lib/impactReports";

export const dynamic = "force-dynamic";

const DAILY_LIMIT = 8; // reports per IP per day
const DC_PROXIMITY_MILES = 25; // keep reports on-topic for a data-center tool

function str(v: unknown, max: number): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

function ipHash(request: Request): string {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const salt = process.env.REPORT_SALT || "arounded-impact-reports";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

// Anonymous resident report. No account required — nothing is public until an
// admin approves it. We store a salted IP hash (never exposed) only to rate-limit.
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const category = String(body.category);
  const severity = Math.round(Number(body.severity));
  const description = str(body.description, 1000);
  const addressLabel = str(body.address_label, 160);
  const lat = Number(body.lat);
  const lng = Number(body.lng);

  if (!isImpactCategory(category)) {
    return NextResponse.json({ ok: false, error: "Pick what you're reporting." }, { status: 400 });
  }
  if (!Number.isFinite(severity) || severity < 1 || severity > 3) {
    return NextResponse.json({ ok: false, error: "Pick how strong it is." }, { status: 400 });
  }
  if (!description || description.length < 10) {
    return NextResponse.json(
      { ok: false, error: "Add a sentence about what you're experiencing (at least 10 characters)." },
      { status: 400 }
    );
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ ok: false, error: "Pick the location you're reporting about." }, { status: 400 });
  }

  const admin = serviceClient();
  const hash = ipHash(request);

  // Rate limit by IP hash.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count: recent } = await admin
    .from("impact_reports")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", hash)
    .gte("created_at", since);
  if ((recent ?? 0) >= DAILY_LIMIT) {
    return NextResponse.json(
      { ok: false, error: "You've submitted several reports today — thank you. Please come back tomorrow." },
      { status: 429 }
    );
  }

  // On-topic guard: must sit near a tracked data center.
  const latDelta = DC_PROXIMITY_MILES / 69;
  const lngDelta = DC_PROXIMITY_MILES / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const { count: nearbyDc } = await admin
    .from("data_centers")
    .select("id", { count: "exact", head: true })
    .gte("lat", lat - latDelta)
    .lte("lat", lat + latDelta)
    .gte("lng", lng - lngDelta)
    .lte("lng", lng + lngDelta);
  if ((nearbyDc ?? 0) === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: "We couldn't find a tracked data center within 25 miles of that spot. Reports currently cover areas near data centers.",
      },
      { status: 422 }
    );
  }

  const { data: inserted, error } = await admin
    .from("impact_reports")
    .insert({
      lat,
      lng,
      category,
      severity,
      description,
      address_label: addressLabel,
      status: "pending",
      ip_hash: hash,
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: inserted?.id });
}
