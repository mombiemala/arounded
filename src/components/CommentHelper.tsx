"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildComment,
  emailSubject,
  STANCES,
  CONCERNS,
  type Stance,
} from "@/lib/commentTemplate";

type Props = {
  eventId: string;
  title: string;
  jurisdictionName?: string | null;
  state?: string | null;
  eventType?: string | null;
  dateLabel?: string | null;
  howToUrl?: string | null;
};

export default function CommentHelper({
  eventId,
  title,
  jurisdictionName,
  state,
  eventType,
  dateLabel,
  howToUrl,
}: Props) {
  const [open, setOpen] = useState(false);
  const [stance, setStance] = useState<Stance>("undecided");
  const [concerns, setConcerns] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [where, setWhere] = useState("");
  const [custom, setCustom] = useState("");
  const [draft, setDraft] = useState("");
  const [edited, setEdited] = useState(false);
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () =>
      buildComment({
        title,
        jurisdictionName,
        state,
        eventType,
        dateLabel,
        stance,
        concerns,
        name,
        where,
        custom,
      }),
    [title, jurisdictionName, state, eventType, dateLabel, stance, concerns, name, where, custom]
  );

  // Keep the draft in sync with the selections until the person edits it by hand.
  useEffect(() => {
    if (!edited) setDraft(generated);
  }, [generated, edited]);

  const toggleConcern = (id: string) =>
    setConcerns((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the textarea is selectable as a fallback */
    }
  };

  const mailto = `mailto:?subject=${encodeURIComponent(
    emailSubject(title, jurisdictionName)
  )}&body=${encodeURIComponent(draft)}`;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-brand hover:text-brand-strong underline underline-offset-2"
      >
        Draft a comment
      </button>
    );
  }

  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-xs border transition-colors ${
      active
        ? "bg-brand text-brand-ink border-brand"
        : "border-line text-ink-soft hover:border-ink hover:text-ink"
    }`;

  return (
    <div className="mt-3 w-full rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-flame-ink">
          Draft a public comment
        </div>
        <button onClick={() => setOpen(false)} className="text-xs text-ink-soft hover:text-ink underline underline-offset-2">
          Close
        </button>
      </div>
      <p className="text-xs text-ink-soft mt-2 leading-relaxed">
        A starting point to make your own — Arounded takes no position. Boards weigh
        specific, firsthand, local comments most. Your comment is public record, so keep it
        accurate and civil.
      </p>

      <fieldset className="mt-4">
        <legend className="text-xs font-medium mb-2">Your position</legend>
        <div className="flex flex-wrap gap-2">
          {STANCES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={stance === s.id}
              onClick={() => setStance(s.id)}
              className={chip(stance === s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-xs font-medium mb-2">What you want them to consider</legend>
        <div className="flex flex-wrap gap-2">
          {CONCERNS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={concerns.includes(c.id)}
              onClick={() => toggleConcern(c.id)}
              className={chip(concerns.includes(c.id))}
            >
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs font-medium">Your name <span className="text-ink-faint">(optional)</span></span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jane Resident"
            className="mt-1 w-full rounded-lg border border-line bg-ground px-3 py-2 text-sm outline-none focus:border-brand"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium">Where you live <span className="text-ink-faint">(optional)</span></span>
          <input
            value={where}
            onChange={(e) => setWhere(e.target.value)}
            placeholder="in Ashburn, near Route 7"
            className="mt-1 w-full rounded-lg border border-line bg-ground px-3 py-2 text-sm outline-none focus:border-brand"
          />
        </label>
      </div>

      <label className="block mt-3">
        <span className="text-xs font-medium">In your own words <span className="text-ink-faint">(optional)</span></span>
        <textarea
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          rows={2}
          placeholder="Anything specific to your situation — what you've seen, what you're worried about or in favor of."
          className="mt-1 w-full rounded-lg border border-line bg-ground px-3 py-2 text-sm outline-none focus:border-brand resize-y"
        />
      </label>

      <div className="mt-4">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-medium">Your comment</span>
          {edited && (
            <button
              onClick={() => { setEdited(false); setDraft(generated); }}
              className="text-[11px] text-ink-soft hover:text-ink underline underline-offset-2"
            >
              Reset to template
            </button>
          )}
        </div>
        <textarea
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setEdited(true); }}
          rows={12}
          aria-label="Your public comment draft"
          className="w-full rounded-lg border border-line bg-ground px-3 py-2 text-sm leading-relaxed outline-none focus:border-brand resize-y font-mono"
        />
      </div>

      <div className="flex flex-wrap gap-2 mt-3">
        <button
          onClick={copy}
          className="px-4 py-2 rounded-lg bg-brand text-brand-ink text-sm font-medium hover:bg-brand-strong transition-colors"
        >
          {copied ? "Copied ✓" : "Copy comment"}
        </button>
        <a
          href={mailto}
          className="px-4 py-2 rounded-lg border-2 border-ink text-sm font-medium hover:bg-hover transition-colors"
        >
          Open in email
        </a>
        {howToUrl && (
          <a
            href={howToUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-lg border border-line text-sm hover:border-ink transition-colors"
          >
            Where to submit →
          </a>
        )}
        <a
          href={`/api/civic-events/${eventId}/ics`}
          className="px-4 py-2 rounded-lg border border-line text-sm hover:border-ink transition-colors"
        >
          Add to calendar
        </a>
      </div>

      <p className="text-[11px] text-ink-faint mt-3 leading-relaxed">
        Drafting aid only — not legal advice. Confirm the deadline and how to submit with the
        jurisdiction before sending; &ldquo;Where to submit&rdquo; opens their official page.
      </p>
    </div>
  );
}
