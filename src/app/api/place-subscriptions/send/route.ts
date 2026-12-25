import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { makeSubUnsubToken } from "@/lib/alertToken";
import { cronUnauthorized } from "@/lib/cronAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

type ChangeRow = {
  subscription_id: string;
  email: string;
  label: string;
  lat: number;
  lng: number;
  change_at: string;
  summary: string;
  dataset: string;
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function digestHtml(label: string, rows: ChangeRow[], siteUrl: string, unsubUrl: string, mapUrl: string): string {
  const items = rows
    .map((r) => {
      const tag = r.dataset === "civic_events" ? "Local decision" : "Data center";
      return `
      <tr><td style="padding:12px 0;border-bottom:1px solid #eee;">
        <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#0f9e8c;">${escapeHtml(tag)} · ${escapeHtml(fmtDate(r.change_at))}</div>
        <div style="font-size:15px;color:#111;margin-top:3px;">${escapeHtml(r.summary)}</div>
      </td></tr>`;
    })
    .join("");

  return `<!doctype html><html><body style="margin:0;background:#f5f7f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:520px;margin:0 auto;padding:24px;">
      <div style="font-size:18px;font-weight:700;color:#111;">Arounded</div>
      <div style="font-size:14px;color:#555;margin-top:4px;">What changed near <strong>${escapeHtml(label)}</strong></div>
      <table style="width:100%;border-collapse:collapse;margin-top:16px;">${items}</table>
      <div style="margin-top:18px;">
        <a href="${escapeHtml(mapUrl)}" style="display:inline-block;background:#0f9e8c;color:#fff;font-size:14px;font-weight:600;text-decoration:none;padding:9px 16px;border-radius:7px;">See it on the map →</a>
      </div>
      <div style="font-size:12px;color:#999;margin-top:24px;line-height:1.6;">
        You asked Arounded to alert you about changes near this address.<br/>
        Always confirm hearing times and how to participate with the jurisdiction.<br/>
        <a href="${escapeHtml(unsubUrl)}" style="color:#999;">Unsubscribe from this address</a>
      </div>
    </div>
  </body></html>`;
}

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ ok: true, skipped: "RESEND_API_KEY not set" });

  const from = process.env.RESEND_FROM || "Arounded <alerts@arounded.app>";
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const allow = (process.env.EMAIL_ALLOWLIST || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.rpc("pending_place_sub_changes");
    if (error) throw error;

    const rows = (data ?? []) as ChangeRow[];
    if (rows.length === 0) return NextResponse.json({ ok: true, sent: 0, subscriptions: 0 });

    // Group changes by subscription.
    const bySub = new Map<string, ChangeRow[]>();
    for (const r of rows) {
      const list = bySub.get(r.subscription_id) ?? [];
      list.push(r);
      bySub.set(r.subscription_id, list);
    }

    const now = new Date().toISOString();
    let sent = 0;
    let subsEmailed = 0;

    for (const [subId, items] of bySub) {
      const first = items[0];
      const email = first.email.toLowerCase();
      // High-water mark for this batch — the newest change we're about to send.
      const newest = items.reduce((max, r) => (r.change_at > max ? r.change_at : max), items[0].change_at);

      // Safety valve: while an allowlist is set, only those addresses get mail.
      // Others still advance their high-water mark so no backlog blasts later.
      if (allow.length > 0 && !allow.includes(email)) {
        await supabase
          .from("place_subscriptions")
          .update({ last_change_seen: newest, updated_at: now })
          .eq("id", subId);
        continue;
      }

      const unsubUrl = `${siteUrl}/api/place-subscriptions/unsubscribe?token=${makeSubUnsubToken(subId)}`;
      const mapUrl = `${siteUrl}/map?lat=${first.lat}&lng=${first.lng}`;
      const subject =
        items.length === 1
          ? `Update near ${first.label}`
          : `${items.length} updates near ${first.label}`;

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: email,
          subject,
          html: digestHtml(first.label, items, siteUrl, unsubUrl, mapUrl),
        }),
      });

      if (res.ok) {
        await supabase
          .from("place_subscriptions")
          .update({ last_change_seen: newest, last_emailed_at: now, updated_at: now })
          .eq("id", subId);
        sent += items.length;
        subsEmailed += 1;
      }
    }

    return NextResponse.json({ ok: true, sent, subscriptions: subsEmailed });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unexpected error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
