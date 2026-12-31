"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createBrowserClient } from "@/lib/supabaseBrowser";
import { useAuth } from "@/lib/useAuth";

// Admin-only "N awaiting review" nudge. Self-gating: the /pending endpoint
// returns 403 for non-admins, so nothing renders for them. Links to the
// moderation queue so auto-detected hearings don't sit unreviewed.
export default function AdminPendingBadge() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user) {
      setCount(0);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await createBrowserClient().auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch("/api/civic-events/pending", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return; // 403 for non-admins — stay invisible
        const json = await res.json();
        if (!cancelled) setCount(Array.isArray(json.events) ? json.events.length : 0);
      } catch {
        /* ignore — the badge is a convenience, not critical */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (count < 1) return null;

  return (
    <Link
      href="/admin/events"
      title="Decision candidates awaiting review"
      className="inline-flex items-center gap-1.5 rounded-full border border-flame-ink/40 bg-flame-ink/10 px-2.5 py-1 text-xs font-medium text-flame-ink hover:bg-flame-ink/15 transition-colors"
    >
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-flame-ink" />
      {count} to review
    </Link>
  );
}
