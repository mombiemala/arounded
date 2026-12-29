"use client";

import { useCallback, useEffect, useState } from "react";
import Navigation from "@/src/components/Navigation";
import { createBrowserClient } from "@/lib/supabaseBrowser";
import { useAuth } from "@/lib/useAuth";

type Check = {
  key: string;
  label: string;
  group: string;
  status: "ok" | "empty" | "error" | "stale";
  count: number | null;
  detail: string | null;
  ms: number;
};

const STATUS_STYLE: Record<Check["status"], { color: string; label: string }> = {
  ok: { color: "#2b8a3e", label: "OK" },
  empty: { color: "#e8590c", label: "EMPTY" },
  error: { color: "#e03131", label: "ERROR" },
  stale: { color: "#f08c00", label: "STALE" },
};

export default function AdminHealthPage() {
  const { loading: authLoading } = useAuth();
  const [state, setState] = useState<"loading" | "denied" | "ready" | "signedout">("loading");
  const [checks, setChecks] = useState<Check[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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
    setRefreshing(true);
    try {
      const res = await fetch("/api/health/sources", { headers: { Authorization: `Bearer ${t}` } });
      if (res.status === 401 || res.status === 403) {
        setState("denied");
        return;
      }
      const json = await res.json();
      setChecks((json.checks ?? []) as Check[]);
      setCheckedAt(json.checkedAt ?? null);
      setState("ready");
    } finally {
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    if (authLoading) return;
    load();
  }, [authLoading, load]);

  const groups = Array.from(new Set(checks.map((c) => c.group)));
  const unhealthy = checks.filter((c) => c.status !== "ok");

  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex items-end justify-between gap-4 mb-2">
          <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tight">Source health</h1>
          <button
            onClick={load}
            disabled={refreshing || state === "loading"}
            className="text-xs px-3 py-1.5 rounded-lg border border-line hover:border-brand/50 hover:text-brand transition-colors disabled:opacity-50"
          >
            {refreshing ? "Checking…" : "Re-check now"}
          </button>
        </div>

        {state === "loading" && <p className="opacity-60 text-sm">Checking sources…</p>}
        {state === "signedout" && <p className="opacity-70 text-sm">Sign in as an admin to view source health.</p>}
        {state === "denied" && <p className="opacity-70 text-sm">This page is for admins.</p>}

        {state === "ready" && (
          <>
            <p className="text-sm opacity-60 mb-6">
              {checks.length - unhealthy.length}/{checks.length} healthy
              {unhealthy.length > 0 && <span className="text-flame-ink"> · {unhealthy.length} need attention</span>}
              {checkedAt && <> · checked {new Date(checkedAt).toLocaleTimeString()}</>}
            </p>

            {groups.map((g) => (
              <div key={g} className="mb-6">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] opacity-65 mb-2">{g}</div>
                <div className="divide-y divide-line border-t border-line">
                  {checks.filter((c) => c.group === g).map((c) => {
                    const s = STATUS_STYLE[c.status];
                    return (
                      <div key={c.key} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{c.label}</div>
                          {c.detail && <div className="text-[11px] opacity-70 leading-snug">{c.detail}</div>}
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-right">
                          <span className="text-[11px] tabular-nums opacity-45">
                            {c.count != null ? `${c.count}` : "—"} · {c.ms}ms
                          </span>
                          <span
                            className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                            style={{ color: s.color, background: `${s.color}1a` }}
                          >
                            {s.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <p className="text-[11px] opacity-65 mt-8 leading-relaxed">
              Checks run live against each upstream feed at a known-populated test point in the coverage area.
              The daily cron runs the same sweep and emails admins only when a source changes state.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
