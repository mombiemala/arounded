import { NextResponse } from "next/server";
import { serviceClient, bearerToken, requireAdmin } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

// Admin-only: resident reports awaiting review.
export async function GET(request: Request) {
  const who = await requireAdmin(bearerToken(request));
  if (!who) {
    return NextResponse.json({ ok: false, error: "Not authorized." }, { status: 403 });
  }

  const admin = serviceClient();
  const { data, error } = await admin
    .from("impact_reports")
    .select("id,created_at,lat,lng,category,severity,description,address_label,status")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, reports: data ?? [] });
}
