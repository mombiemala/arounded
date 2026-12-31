"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import AdminEventForm from "@/src/components/AdminEventForm";
import { createBrowserClient } from "@/lib/supabaseBrowser";
import { useAuth } from "@/lib/useAuth";
import {
  EVENT_TYPE_LABEL,
  eventTarget,
  formatEventDate,
  type CivicEvent,
} from "@/lib/civicEvents";

type Row = Omit<CivicEvent, "jurisdiction"> & {
  jurisdiction: { name: string | null; state: string | null } | null;
};

type EditForm = { title: string; description: string; how_to_comment_url: string };

export default function AdminEventsPage() {
  const { loading: authLoading } = useAuth();
  const [state, setState] = useState<"loading" | "denied" | "ready" | "signedout">("loading");
  const [events, setEvents] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<EditForm>({ title: "", description: "", how_to_comment_url: "" });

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
    const res = await fetch("/api/civic-events/pending", { headers: { Authorization: `Bearer ${t}` } });
    if (res.status === 403) {
      setState("denied");
      return;
    }
    const json = await res.json();
    setEvents((json.events ?? []) as Row[]);
    setState("ready");
  }, [token]);

  useEffect(() => {
    if (authLoading) return;
    load();
  }, [authLoading, load]);

  const moderate = async (id: string, action: "confirm" | "reject") => {
    setBusy(id);
    try {
      const t = await token();
      const res = await fetch("/api/civic-events/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ id, action }),
      });
      if (res.ok) setEvents((prev) => prev.filter((e) => e.id !== id));
    } finally {
      setBusy(null);
    }
  };

  const startEdit = (e: Row) => {
    setEditId(e.id);
    setForm({
      title: e.title ?? "",
      description: e.description ?? "",
      how_to_comment_url: e.how_to_comment_url ?? "",
    });
  };

  // Clean up an auto-detected candidate's title/details before publishing it.
  const saveEdit = async (id: string) => {
    setBusy(id);
    try {
      const t = await token();
      const res = await fetch("/api/civic-events/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ id, action: "edit", ...form }),
      });
      if (res.ok) {
        setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, ...form } : e)));
        setEditId(null);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3">Moderation</div>
        <h1 className="text-5xl font-black uppercase tracking-tight leading-[0.9] mb-4">Review submissions</h1>
        <p className="opacity-70 leading-relaxed max-w-2xl mb-10">
          Community-submitted hearings appear live, badged &quot;unconfirmed.&quot; Auto-ingested candidates from
          county calendars stay hidden until you confirm them. Auto-detected titles are often generic
          (&quot;Board of Supervisors Public Hearing&quot;) — <strong>Edit</strong> to a specific title before
          confirming, then confirm (it goes public and alerts nearby saved places) or reject spam and
          duplicates.
        </p>

        {state === "loading" && <p className="opacity-60 text-sm">Loading…</p>}

        {state === "signedout" && (
          <p className="border-l-2 border-line pl-4 text-sm opacity-70">
            <Link href="/login" className="text-brand hover:text-brand-strong underline underline-offset-2">Sign in</Link> with an admin
            account to review submissions.
          </p>
        )}

        {state === "denied" && (
          <p className="border-l-2 border-line pl-4 text-sm opacity-70">
            This area is for moderators. If that should be you, add your email to the admin allowlist or set
            your account as an admin.
          </p>
        )}

        {state === "ready" && <AdminEventForm onCreated={load} />}

        {state === "ready" && (
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-3">
            Awaiting review
          </div>
        )}

        {state === "ready" && events.length === 0 && (
          <p className="border-l-2 border-line pl-4 text-sm opacity-70">
            Nothing waiting for review. New community submissions will show up here.
          </p>
        )}

        {state === "ready" && events.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {events.map((e) => {
              const jz = Array.isArray(e.jurisdiction) ? e.jurisdiction[0] : e.jurisdiction;
              const place = jz ? [jz.name, jz.state].filter(Boolean).join(", ") : null;
              return (
                <li key={e.id} className="py-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] opacity-70">
                          {EVENT_TYPE_LABEL[e.event_type] ?? e.event_type}
                          {place ? ` · ${place}` : ""}
                        </span>
                        {e.source?.startsWith("ingest:") ? (
                          <span className="font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded bg-brand/15 text-brand">
                            Auto-ingested
                          </span>
                        ) : (
                          <span className="font-mono text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded bg-surface-2 opacity-60">
                            Community
                          </span>
                        )}
                      </div>
                      {editId === e.id ? (
                        <div className="mt-1 space-y-2 max-w-xl">
                          <label className="block">
                            <span className="text-[11px] font-medium opacity-70">Title</span>
                            <input
                              value={form.title}
                              onChange={(ev) => setForm((f) => ({ ...f, title: ev.target.value }))}
                              placeholder="e.g. RZ-2026-LO-0012 — Broadlands data center rezoning"
                              className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] font-medium opacity-70">Description</span>
                            <textarea
                              value={form.description}
                              onChange={(ev) => setForm((f) => ({ ...f, description: ev.target.value }))}
                              rows={2}
                              className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand resize-y"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] font-medium opacity-70">How-to-comment URL</span>
                            <input
                              value={form.how_to_comment_url}
                              onChange={(ev) => setForm((f) => ({ ...f, how_to_comment_url: ev.target.value }))}
                              placeholder="https://…"
                              className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand"
                            />
                          </label>
                        </div>
                      ) : (
                        <>
                          <div className="font-semibold leading-snug">{e.title}</div>
                          <div className="text-sm opacity-60 mt-1">
                            {formatEventDate(eventTarget(e))}
                            {e.comment_deadline && e.starts_at
                              ? ` · comment closes ${formatEventDate(e.comment_deadline)}`
                              : ""}
                          </div>
                          {e.description && <p className="text-sm opacity-70 mt-1.5 max-w-xl">{e.description}</p>}
                        </>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
                        {e.how_to_comment_url && (
                          <a href={e.how_to_comment_url} target="_blank" rel="noopener noreferrer" className="text-brand hover:text-brand-strong underline underline-offset-2">
                            Comment link
                          </a>
                        )}
                        {e.source_url && (
                          <a href={e.source_url} target="_blank" rel="noopener noreferrer" className="opacity-60 hover:opacity-100">
                            Source
                          </a>
                        )}
                        <a href={`/map?lat=${e.lat}&lng=${e.lng}`} className="opacity-60 hover:opacity-100">
                          On the map
                        </a>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      {editId === e.id ? (
                        <>
                          <button
                            onClick={() => saveEdit(e.id)}
                            disabled={busy === e.id || !form.title.trim()}
                            className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-sm font-medium hover:bg-brand-strong transition-colors disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditId(null)}
                            disabled={busy === e.id}
                            className="px-3 py-1.5 rounded-lg border border-line text-sm hover:border-ink transition-colors disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => moderate(e.id, "confirm")}
                            disabled={busy === e.id}
                            className="px-3 py-1.5 rounded-lg bg-brand text-brand-ink text-sm font-medium hover:bg-brand-strong transition-colors disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => startEdit(e)}
                            disabled={busy === e.id}
                            className="px-3 py-1.5 rounded-lg border border-line text-sm hover:border-ink transition-colors disabled:opacity-50"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => moderate(e.id, "reject")}
                            disabled={busy === e.id}
                            className="px-3 py-1.5 rounded-lg border border-line text-sm hover:border-clay hover:text-clay transition-colors disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
