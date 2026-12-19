import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cronUnauthorized } from "@/lib/cronAuth";
import { adminRecipients } from "@/lib/adminAuth";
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

  // A source must fail on consecutive sweeps before it counts as "down" for
  // alerting, so a single transient timeout from a slow county/federal server
  // doesn't page anyone. (The checks also retry once internally; this gate adds
  // a second layer across runs.)
  const FAIL_THRESHOLD = 2;

  type Prev = { status: string; fail_streak: number; alerted: boolean; ok_at: string | null };
  const { data: prevRows } = await admin.from("source_health").select("source,status,fail_streak,alerted,ok_at");
  const prev = new Map<string, Prev>();
  for (const r of (prevRows ?? []) as (Prev & { source: string })[]) {
    prev.set(r.source, { status: r.status, fail_streak: r.fail_streak ?? 0, alerted: r.alerted ?? false, ok_at: r.ok_at ?? null });
  }

  const now = new Date().toISOString();
  const newlyBad: SourceCheck[] = []; // crossed the failure threshold this run
  const recovered: SourceCheck[] = []; // came back after we'd alerted it down

  const rows = checks.map((c) => {
    const p = prev.get(c.key);
    const common = { source: c.key, label: c.label, status: c.status, count: c.count, detail: c.detail, checked_at: now };
    if (c.status === "ok") {
      if (p?.alerted) recovered.push(c);
      return { ...common, ok_at: now, fail_streak: 0, alerted: false };
    }
    const fail_streak = (p?.fail_streak ?? 0) + 1;
    const crossed = fail_streak >= FAIL_THRESHOLD;
    const alreadyAlerted = p?.alerted ?? false;
    if (crossed && !alreadyAlerted) newlyBad.push(c);
    return { ...common, ok_at: p?.ok_at ?? null, fail_streak, alerted: crossed || alreadyAlerted };
  });

  await admin.from("source_health").upsert(rows, { onConflict: "source" });

  const unhealthy = checks.filter((c) => c.status !== "ok");
  const pending = rows.filter((r) => r.status !== "ok" && !r.alerted).map((r) => r.source); // failing but not yet confirmed

  let emailed = false;
  const recipients = await adminRecipients();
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
    pending, // failing but under the alert threshold (dampened)
    emailed,
  });
}
