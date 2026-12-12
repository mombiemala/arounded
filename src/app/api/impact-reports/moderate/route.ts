import { NextResponse } from "next/server";
import { serviceClient, bearerToken, requireAdmin } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

function str(v: unknown, max: number): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

// Admin-only: approve or reject a resident report. Approving makes it public on
// the map; rejecting hides it.
export async function POST(request: Request) {
  const who = await requireAdmin(bearerToken(request));
  if (!who) {
    return NextResponse.json({ ok: false, error: "Not authorized." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const id = str(body.id, 64);
  const action = String(body.action);
  if (!id) return NextResponse.json({ ok: false, error: "Missing report id." }, { status: 400 });

  const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : null;
  if (!status) return NextResponse.json({ ok: false, error: "Unknown action." }, { status: 400 });

  const admin = serviceClient();
  const { error } = await admin
    .from("impact_reports")
    .update({ status, moderated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
