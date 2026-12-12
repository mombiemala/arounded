"use client";

import { useEffect, useState } from "react";
import { geocodeForward, type PlaceHit } from "@/lib/conditions";
import { IMPACT_CATEGORIES, SEVERITY_LABEL, type ImpactCategory } from "@/lib/impactReports";

export default function ReportForm({ initial }: { initial?: PlaceHit | null }) {
  const [place, setPlace] = useState<PlaceHit | null>(initial ?? null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceHit[]>([]);
  const [category, setCategory] = useState<ImpactCategory | null>(null);
  const [severity, setSeverity] = useState<number>(2);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (place) return;
    const q = query.trim();
    const t = setTimeout(async () => {
      if (q.length < 3) {
        setResults([]);
        return;
      }
      try {
        setResults(await geocodeForward(q));
      } catch {
        setResults([]);
      }
    }, q.length < 3 ? 0 : 250);
    return () => clearTimeout(t);
  }, [query, place]);

  const submit = async () => {
    if (!place || !category) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/impact-reports/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: place.center[1],
          lng: place.center[0],
          address_label: place.place_name,
          category,
          severity,
          description: description.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error ?? "Something went wrong.");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-xl border-2 border-brand/40 bg-brand/[0.05] p-6">
        <div className="text-lg font-semibold mb-1">Thank you — report received.</div>
        <p className="text-sm opacity-75 leading-relaxed">
          A moderator will review it before it appears on the map. Your name and exact address are never
          published.
        </p>
        <button
          onClick={() => {
            setDone(false);
            setCategory(null);
            setSeverity(2);
            setDescription("");
          }}
          className="mt-4 px-4 py-2 rounded-lg border-2 border-ink text-sm font-medium hover:bg-hover transition-colors"
        >
          Report something else
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-ink overflow-hidden divide-y divide-line">
      {/* Location */}
      <div className="p-5">
        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand/80 mb-3">1 · Where</div>
        {place ? (
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm min-w-0 truncate">{place.place_name}</div>
            <button
              onClick={() => { setPlace(null); setQuery(""); }}
              className="shrink-0 text-xs px-2.5 py-1 rounded-lg border border-line hover:border-brand/50 hover:text-brand transition-colors"
            >
              Change
            </button>
          </div>
        ) : (
          <div className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Address, intersection, or ZIP near what you're reporting"
              aria-label="Location"
              className="w-full rounded-lg border border-line bg-hover px-3 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-brand/60 transition-colors"
            />
            {results.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-lg border border-line overflow-hidden bg-ground shadow-lg">
                {results.slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => { setPlace(r); setResults([]); }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-surface-2 border-b border-line last:border-b-0"
                  >
                    {r.place_name}
                  </button>
                ))}
              </div>
            )}
            <p className="text-[11px] opacity-50 mt-2">Pick a nearby landmark if you&apos;d rather not use your own address.</p>
          </div>
        )}
      </div>

      {/* Category */}
      <div className="p-5">
        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand/80 mb-3">2 · What</div>
        <div className="flex flex-wrap gap-2">
          {IMPACT_CATEGORIES.map((c) => (
            <button
              key={c.value}
              onClick={() => setCategory(c.value)}
              className={`text-sm px-3 py-1.5 rounded-full border transition-colors flex items-center gap-2 ${
                category === c.value ? "border-ink bg-hover" : "border-line hover:border-line/80"
              }`}
            >
              <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Severity */}
      <div className="p-5">
        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand/80 mb-3">3 · How strong</div>
        <div className="flex gap-2">
          {[1, 2, 3].map((s) => (
            <button
              key={s}
              onClick={() => setSeverity(s)}
              className={`text-sm px-4 py-1.5 rounded-lg border transition-colors ${
                severity === s ? "border-ink bg-hover font-medium" : "border-line hover:border-line/80"
              }`}
            >
              {SEVERITY_LABEL[s]}
            </button>
          ))}
        </div>
      </div>

      {/* Description */}
      <div className="p-5">
        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand/80 mb-3">4 · Describe it</div>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
          rows={4}
          placeholder="What do you notice, and when? e.g. “A low hum at night, worse in summer. Can hear it indoors with the windows closed.”"
          className="w-full rounded-lg border border-line bg-hover px-3 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-brand/60 transition-colors resize-y"
        />
        <div className="text-[11px] opacity-45 mt-1 text-right">{description.trim().length}/1000</div>
      </div>

      {/* Submit */}
      <div className="p-5 bg-brand/[0.04]">
        {error && <p className="text-xs text-red-400 mb-3">{error}</p>}
        <button
          onClick={submit}
          disabled={submitting || !place || !category || description.trim().length < 10}
          className="px-5 py-2.5 rounded-lg bg-brand text-brand-ink text-sm font-semibold hover:bg-brand-strong transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {submitting ? "Sending…" : "Submit report"}
        </button>
        <p className="text-[11px] opacity-55 mt-3 leading-relaxed">
          Anonymous. No account needed. Nothing is published until a moderator reviews it, and your name and
          exact address are never shown.
        </p>
      </div>
    </div>
  );
}
