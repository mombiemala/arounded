import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { makeSubConfirmToken, makeSubUnsubToken } from "@/lib/alertToken";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function escapeHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Deliberately permissive but enough to reject obvious junk; Resend rejects the
// rest and unconfirmed rows never email anyone.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RADII = new Set([3, 5, 10]);

function confirmEmailHtml(label: string, confirmUrl: string, unsubUrl: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f5f7f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:520px;margin:0 auto;padding:24px;">
      <div style="font-size:18px;font-weight:700;color:#111;">Arounded</div>
      <div style="font-size:15px;color:#333;margin-top:16px;line-height:1.6;">
        Confirm you'd like alerts when something changes near
        <strong>${escapeHtml(label)}</strong> — a new data center proposed or
        changing status, or a local hearing or comment deadline within your radius.
      </div>
      <div style="margin-top:20px;">
        <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#0f9e8c;color:#fff;font-size:15px;font-weight:600;text-decoration:none;padding:11px 18px;border-radius:8px;">Confirm my alerts</a>
      </div>
      <div style="font-size:12px;color:#999;margin-top:24px;line-height:1.6;">
        If you didn't request this, you can ignore this email — no alerts are sent
        until you confirm.<br/>
        <a href="${escapeHtml(unsubUrl)}" style="color:#999;">Not you? Remove this address</a>
      </div>
    </div>
  </body></html>`;
}

export async function POST(request: Request) {
  let body: { email?: string; label?: string; lat?: number; lng?: number; radius?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const radius = RADII.has(Number(body.radius)) ? Number(body.radius) : 5;
  const label =
    (String(body.label ?? "").trim() || `${lat.toFixed(3)}, ${lng.toFixed(3)}`).slice(0, 80);

  if (!EMAIL_RE.test(email) || email.length > 160) {
    return NextResponse.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ ok: false, error: "Pick an address first." }, { status: 400 });
  }

  // Neutral response used for every success path, so the endpoint never reveals
  // whether an address is already subscribed.
  const neutral = NextResponse.json({ ok: true });

  try {
    const supabase = getSupabase();

    // Light rate limit: cap new rows per email in a short window.
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count: recent } = await supabase
      .from("place_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("email", email)
      .gte("created_at", since);
    if ((recent ?? 0) >= 5) {
      return NextResponse.json(
        { ok: false, error: "Too many requests — try again in a few minutes." },
        { status: 429 }
      );
    }

    // Dedupe on (email, ~address). Coordinates rounded to ~11 m so the same spot
    // from search vs. map click collapses to one subscription.
    const rLat = Math.round(lat * 1e4) / 1e4;
    const rLng = Math.round(lng * 1e4) / 1e4;
    const { data: existing } = await supabase
      .from("place_subscriptions")
      .select("id,confirmed_at,unsubscribed_at")
      .eq("email", email)
      .gte("lat", rLat - 0.00005)
      .lte("lat", rLat + 0.00005)
      .gte("lng", rLng - 0.00005)
      .lte("lng", rLng + 0.00005)
      .limit(1)
      .maybeSingle();

    let id: string;
    let needsConfirmEmail = true;

    if (existing) {
      id = existing.id;
      // Re-activate an unsubscribed row; refresh radius/label either way.
      await supabase
        .from("place_subscriptions")
        .update({ radius_miles: radius, label, unsubscribed_at: null, updated_at: new Date().toISOString() })
        .eq("id", id);
      // Already confirmed and active — nothing to confirm, stay neutral.
      if (existing.confirmed_at && !existing.unsubscribed_at) needsConfirmEmail = false;
    } else {
      const { data: inserted, error } = await supabase
        .from("place_subscriptions")
        .insert({ email, label, lat, lng, radius_miles: radius })
        .select("id")
        .single();
      if (error) throw error;
      id = inserted.id;
    }

    if (!needsConfirmEmail) return neutral;

    const apiKey = process.env.RESEND_API_KEY;
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
    if (!apiKey) {
      // Can't send the confirm link; the row stays pending. Surface it in dev.
      return NextResponse.json({ ok: true, pending: true, note: "RESEND_API_KEY not set" });
    }

    // Building-phase safety valve, mirrored from send-emails: while an allowlist
    // is set, only those addresses receive real mail.
    const allow = (process.env.EMAIL_ALLOWLIST || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allow.length > 0 && !allow.includes(email)) {
      // Pretend success (row is pending); no mail leaves the allowlist.
      return neutral;
    }

    const from = process.env.RESEND_FROM || "Arounded <alerts@arounded.app>";
    const confirmUrl = `${siteUrl}/api/place-subscriptions/confirm?token=${makeSubConfirmToken(id)}`;
    const unsubUrl = `${siteUrl}/api/place-subscriptions/unsubscribe?token=${makeSubUnsubToken(id)}`;

    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: email,
        subject: `Confirm alerts near ${label}`,
        html: confirmEmailHtml(label, confirmUrl, unsubUrl),
      }),
    });

    return neutral;
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
