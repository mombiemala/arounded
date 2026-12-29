"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import { createBrowserClient } from "@/lib/supabaseBrowser";
import { useAuth } from "@/lib/useAuth";
import { categoryLabel, categoryColor, SEVERITY_LABEL } from "@/lib/impactReports";

type Row = {
  id: string;
  created_at: string;
  lat: number;
  lng: number;
  category: string;
  severity: number;
  description: string | null;
  address_label: string | null;
};

export default function AdminReportsPage() {
  const { loading: authLoading } = useAuth();
  const [state, setState] = useState<"loading" | "denied" | "ready" | "signedout">("loading");
  const [reports, setReports] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const token = useCallback(async () => {
    const { data } = await createBrowserClient().auth.getSession();
    return data.session?.access_token ?? "";
  }, []);

  const load = useCallback(async () => {
    const t = await token();
    if (!t) {
      setState("signedout");
      return;
    }
    const res = await fetch("/api/impact-reports/pending", { headers: { Authorization: `Bearer ${t}` } });
    if (res.status === 403) {
      setState("denied");
      return;
    }
    const json = await res.json();
    setReports((json.reports ?? []) as Row[]);
    setState("ready");
  }, [token]);

  useEffect(() => {
    if (authLoading) return;
    load();
  }, [authLoading, load]);

  const moderate = async (id: string, action: "approve" | "reject") => {
    setBusy(id);
    try {
      const t = await token();
      const res = await fetch("/api/impact-reports/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ id, action }),
      });
      if (res.ok) setReports((prev) => prev.filter((r) => r.id !== id));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3">Moderation</div>
        <h1 className="text-5xl font-black uppercase tracking-tight leading-[0.9] mb-4">Resident reports</h1>
        <p className="opacity-70 leading-relaxed max-w-2xl mb-10">
          Anonymous reports from residents. Nothing is public until you approve it. Approve genuine first-hand
          accounts; reject spam, abuse, or anything off-topic. We don&apos;t verify the underlying claim — just
          keep the queue clean.{" "}
          <Link href="/admin/events" className="text-brand hover:text-brand-strong underline underline-offset-2">Hearings queue →</Link>
        </p>

        {state === "loading" && <p className="opacity-60 text-sm">Loading…</p>}

        {state === "signedout" && (
          <p className="border-l-2 border-line pl-4 text-sm opacity-70">
            <Link href="/login" className="text-brand hover:text-brand-strong underline underline-offset-2">Sign in</Link> with an admin
            account to review reports.
          </p>
        )}

        {state === "denied" && (
          <p className="border-l-2 border-line pl-4 text-sm opacity-70">
            This area is for moderators. If that should be you, add your email to the admin allowlist or set
            your account as an admin.
          </p>
        )}

        {state === "ready" && reports.length === 0 && (
          <p className="border-l-2 border-line pl-4 text-sm opacity-70">
            Nothing waiting for review. New resident reports will show up here.
          </p>
        )}

        {state === "ready" && reports.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {reports.map((r) => (
              <li key={r.id} className="py-5">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: categoryColor(r.category) }} />
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] opacity-70">
                        {categoryLabel(r.category)} · {SEVERITY_LABEL[r.severity] ?? r.severity}
                      </span>
                      <span className="font-mono text-[10px] opacity-65">
                        {new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </span>
                    </div>
                    {r.description && <p className="text-sm leading-relaxed">{r.description}</p>}
                    <div className="text-xs opacity-70 mt-1.5">
                      {r.address_label ?? `${r.lat.toFixed(3)}, ${r.lng.toFixed(3)}`}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => moderate(r.id, "approve")}
                      disabled={busy === r.id}
                      className="text-xs px-3 py-1.5 rounded-lg bg-brand text-brand-ink font-medium hover:bg-brand-strong transition-colors disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => moderate(r.id, "reject")}
                      disabled={busy === r.id}
                      className="text-xs px-3 py-1.5 rounded-lg border border-line hover:border-red-500/50 hover:text-red-400 transition-colors disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
