import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cronUnauthorized } from "@/lib/cronAuth";
import { runSourceChecks, type SourceCheck } from "@/lib/sourceChecks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function esc(v: unknown): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const STATUS_COLOR: Record<string, string> = {
  ok: "#2b8a3e", empty: "#e8590c", error: "#e03131", stale: "#f08c00",
};

function row(c: SourceCheck): string {
  const color = STATUS_COLOR[c.status] ?? "#666";
  return `<tr>
    <td style="padding:6px 10px;border-bottom:1px solid #eee;"><strong>${esc(c.label)}</strong><div style="color:#888;font-size:12px;">${esc(c.group)}</div></td>
    <td style="padding:6px 10px;border-bottom:1px solid #eee;color:${color};font-weight:600;text-transform:uppercase;font-size:12px;">${esc(c.status)}</td>
    <td style="padding:6px 10px;border-bottom:1px solid #eee;color:#555;font-size:13px;">${c.count != null ? esc(c.count) : "—"}${c.detail ? ` · ${esc(c.detail)}` : ""}</td>
  </tr>`;
}

// Cron: run the source checks, persist a snapshot, and email admins only when
// the set of unhealthy sources changes (something newly broke, or recovered) —
// so a persistent outage doesn't spam a daily alert.
export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;

  const checks = await runSourceChecks();
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

  const { data: prevRows } = await admin.from("source_health").select("source,status");
  const prev = new Map<string, string>();
  for (const r of (prevRows ?? []) as { source: string; status: string }[]) prev.set(r.source, r.status);

  const now = new Date().toISOString();
  const rows = checks.map((c) => ({
    source: c.key,
    label: c.label,
    status: c.status,
    count: c.count,
    detail: c.detail,
    checked_at: now,
    ok_at: c.status === "ok" ? now : null, // preserved below for non-ok
  }));

  // Keep the last-ok timestamp for sources that aren't ok right now.
  const { data: okRows } = await admin.from("source_health").select("source,ok_at");
  const prevOkAt = new Map<string, string | null>();
  for (const r of (okRows ?? []) as { source: string; ok_at: string | null }[]) prevOkAt.set(r.source, r.ok_at);
  for (const r of rows) if (r.status !== "ok") r.ok_at = prevOkAt.get(r.source) ?? null;

  await admin.from("source_health").upsert(rows, { onConflict: "source" });

  const newlyBad = checks.filter((c) => c.status !== "ok" && (prev.get(c.key) ?? "ok") === "ok");
  const recovered = checks.filter((c) => c.status === "ok" && prev.has(c.key) && prev.get(c.key) !== "ok");
  const unhealthy = checks.filter((c) => c.status !== "ok");

  let emailed = false;
  const recipients = (process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM || "Arounded <alerts@arounded.app>";
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");

  if ((newlyBad.length > 0 || recovered.length > 0) && apiKey && recipients.length > 0) {
    const subject = newlyBad.length > 0
      ? `⚠️ ${newlyBad.length} data source${newlyBad.length === 1 ? "" : "s"} down — Arounded`
      : `✅ ${recovered.length} data source${recovered.length === 1 ? "" : "s"} recovered — Arounded`;
    const html = `
      <div style="font-family:system-ui,sans-serif;max-width:640px;margin:0 auto;color:#222;">
        <h2 style="margin:0 0 4px;">Source health changed</h2>
        <p style="color:#666;margin:0 0 16px;">${esc(checks.length - unhealthy.length)}/${esc(checks.length)} sources healthy as of ${esc(new Date().toUTCString())}.</p>
        ${newlyBad.length ? `<h3 style="color:#e03131;margin:16px 0 6px;">Newly down</h3><table style="border-collapse:collapse;width:100%;">${newlyBad.map(row).join("")}</table>` : ""}
        ${recovered.length ? `<h3 style="color:#2b8a3e;margin:16px 0 6px;">Recovered</h3><table style="border-collapse:collapse;width:100%;">${recovered.map(row).join("")}</table>` : ""}
        ${unhealthy.length ? `<h3 style="margin:16px 0 6px;">All currently unhealthy</h3><table style="border-collapse:collapse;width:100%;">${unhealthy.map(row).join("")}</table>` : ""}
        ${siteUrl ? `<p style="margin-top:16px;"><a href="${esc(siteUrl)}/admin/health" style="color:#0f9e8c;">Open the health dashboard →</a></p>` : ""}
      </div>`;
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: recipients, subject, html }),
      });
      emailed = res.ok;
    } catch {
      emailed = false;
    }
  }

  return NextResponse.json({
    ok: true,
    total: checks.length,
    healthy: checks.length - unhealthy.length,
    unhealthy: unhealthy.length,
    newlyBad: newlyBad.map((c) => c.key),
    recovered: recovered.map((c) => c.key),
    emailed,
  });
}
