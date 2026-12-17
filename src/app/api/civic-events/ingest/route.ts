import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseICal } from "@/lib/ingest/ical";
import { parseRss, bodyOf, parseTitleDate, easternYMD, sameYMD, extractDcItems, type YMD } from "@/lib/ingest/granicus";
import { SOURCES, isRelevantMeeting, buildCandidate, matchDataCenter, type Candidate } from "@/lib/ingest/sources";
import { cronUnauthorized } from "@/lib/cronAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HORIZON_DAYS = 120;
const MAX_ENRICH = 8; // cap agenda fetches per run to stay within the time budget

async function fetchText(url: string, ms: number): Promise<{ text: string | null; status: number; error?: string }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "AroundedIngest/1.0 (+https://arounded.heykamala.com)" },
      redirect: "follow",
    });
    const text = res.ok ? await res.text() : null;
    return { text, status: res.status };
  } catch (e) {
    return { text: null, status: 0, error: e instanceof Error ? e.message : "fetch failed" };
  } finally {
    clearTimeout(t);
  }
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .slice(0, 200_000);
}

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const dryRun = searchParams.get("dry") === "1";

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const now = Date.now();
  const horizon = now + HORIZON_DAYS * 86_400_000;
  const report: Record<string, unknown>[] = [];
  let totalStaged = 0;

  for (const src of SOURCES) {
    const { data: jz } = await admin
      .from("jurisdictions")
      .select("id")
      .eq("name", src.jurisdictionName)
      .eq("state", src.jurisdictionState)
      .maybeSingle();
    const jurisdictionId = (jz as { id: string } | null)?.id ?? null;

    for (const feed of src.icalFeeds) {
      const res = await fetchText(feed, 9000);
      const entry: Record<string, unknown> = { source: src.slug, feed, status: res.status };
      if (!res.text) {
        entry.error = res.error ?? `no body (status ${res.status})`;
        report.push(entry);
        continue;
      }

      const events = parseICal(res.text);
      const upcoming = events.filter(
        (e) => e.start && e.start.getTime() >= now && e.start.getTime() <= horizon
      );
      const relevant = upcoming.filter((e) => isRelevantMeeting(e.summary));
      entry.parsed = events.length;
      entry.upcoming = upcoming.length;
      entry.relevant = relevant.length;
      entry.sampleTitles = relevant.slice(0, 5).map((e) => e.summary);

      if (dryRun) {
        entry.feedMentionsDC = /data\s?cent(?:er|re)/i.test(res.text);
        entry.sampleEvents = relevant.slice(0, 6).map((e) => ({
          summary: e.summary,
          hasUrl: !!e.url,
          descLen: e.description.length,
          url: e.url,
        }));
        // Probe agenda enrichment on the first few events that carry a URL.
        const probes: Record<string, unknown>[] = [];
        for (const e of relevant.filter((e) => e.url && /^https?:\/\//i.test(e.url)).slice(0, 3)) {
          const a = await fetchText(e.url!, 6000);
          const txt = a.text ? htmlToText(a.text) : "";
          probes.push({ url: e.url, status: a.status, agendaLen: txt.length, dcHits: matchDataCenter(txt), err: a.error });
        }
        entry.agendaProbes = probes;
      }

      // Best-effort agenda enrichment (bounded) to flag data-center relevance.
      const candidates: Candidate[] = [];
      let enriched = 0;
      for (const ev of relevant) {
        let agendaText: string | undefined;
        if (ev.url && /^https?:\/\//i.test(ev.url) && enriched < MAX_ENRICH) {
          enriched++;
          const a = await fetchText(ev.url, 5000);
          if (a.text) agendaText = htmlToText(a.text);
        }
        const c = buildCandidate(src, ev, agendaText);
        if (c) candidates.push({ ...c, jurisdiction_id: jurisdictionId } as Candidate & { jurisdiction_id: string | null });
      }
      entry.candidates = candidates.length;
      entry.dcMatches = candidates.filter((c) => c.dcMatched).length;

      if (!dryRun && candidates.length > 0) {
        const rows = candidates.map(({ dcMatched, ...row }) => {
          void dcMatched;
          return row;
        });
        const { error, count } = await admin
          .from("civic_events")
          .upsert(rows, { onConflict: "source,source_id", ignoreDuplicates: true, count: "exact" });
        if (error) entry.upsertError = error.message;
        else {
          entry.staged = count ?? 0;
          totalStaged += count ?? 0;
        }
      }
      report.push(entry);
    }

    // Granicus-primary staging: for counties with no iCal feed (e.g. Prince
    // William), pull upcoming public hearings straight from the agenda RSS.
    // Only stage hearings whose agenda actually mentions a data center, so a
    // mis-targeted view stages nothing rather than noise.
    if (!dryRun && src.granicus && src.granicusPrimary) {
      const dayKey = (d: YMD) => d.y * 372 + d.m * 31 + d.d; // monotonic, compare-only
      const lo = easternYMD(new Date(now).toISOString());
      const hi = easternYMD(new Date(horizon).toISOString());
      const loKey = lo ? dayKey(lo) : 0;
      const hiKey = hi ? dayKey(hi) : Number.MAX_SAFE_INTEGER;

      const views = [...new Set([src.granicus.currentViewId, ...src.granicus.viewIds])];
      const seen = new Set<string>();
      const rows: Record<string, unknown>[] = [];
      let scanned = 0;
      for (const v of views) {
        if (scanned >= MAX_ENRICH) break;
        const r = await fetchText(`${src.granicus.base}/ViewPublisherRSS.php?view_id=${v}&mode=agendas`, 9000);
        for (const it of r.text ? parseRss(r.text) : []) {
          if (scanned >= MAX_ENRICH) break;
          const body = bodyOf(it.title);
          const date = parseTitleDate(it.title);
          // No "public hearing" title filter here: granicus-primary counties
          // (e.g. Prince William) fold hearings into regular PC/BCS meetings.
          // The data-center agenda scan below is what gates relevance.
          if (!it.link || !body || !date) continue;
          const k = dayKey(date);
          if (k < loKey || k > hiKey) continue; // upcoming, within the horizon
          if (seen.has(it.link)) continue;
          seen.add(it.link);
          scanned++;
          // Some sites (Fairfax) serve the machine-readable agenda from
          // GeneratedAgendaViewer.php; AgendaViewer.php just redirects to a page.
          const agendaUrl = src.generatedAgenda
            ? it.link.replace("/AgendaViewer.php", "/GeneratedAgendaViewer.php")
            : it.link;
          const a = await fetchText(agendaUrl, 8000);
          const dcItems = a.text ? extractDcItems(htmlToText(a.text)) : [];
          if (!dcItems.length) continue; // only data-center-relevant hearings
          const idm = /(?:event_id|clip_id)=(\d+)/i.exec(it.link);
          const stableKey = idm
            ? idm[1]
            : Math.abs([...it.link].reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 0)).toString(36);
          const label = src.bodyLabels[body];
          const codes = dcItems.filter((x) => /^[A-Z]{2,5}[-\s]?\d{4}/.test(x)).slice(0, 3);
          rows.push({
            title: (codes.length
              ? `${label} — data-center hearing (${codes.join(", ")})`
              : `${label} — data-center public hearing`).slice(0, 200),
            event_type: "hearing",
            status: "pending_review",
            confirmed: false,
            starts_at: new Date(Date.UTC(date.y, date.m, date.d, 23, 0, 0)).toISOString(), // ~7pm ET
            lat: src.defaultLat,
            lng: src.defaultLng,
            description: `On the agenda: ${dcItems.join("; ")}. Auto-detected from the county agenda — verify the exact item and time, then confirm to publish.`.slice(0, 1000),
            how_to_comment_url: src.howToCommentUrl,
            source: `ingest:${src.slug}`,
            source_url: it.link,
            source_id: `${src.slug}:${stableKey}`.slice(0, 200),
            jurisdiction_id: jurisdictionId,
          });
        }
      }
      let staged = 0;
      let upsertError: string | undefined;
      if (rows.length) {
        const { error, count } = await admin
          .from("civic_events")
          .upsert(rows, { onConflict: "source,source_id", ignoreDuplicates: true, count: "exact" });
        if (error) upsertError = error.message;
        else staged = count ?? 0;
      }
      totalStaged += staged;
      report.push({ source: src.slug, granicusPrimary: true, matched: rows.length, staged, upsertError });
    }

    // Granicus-primary probe: for a county we stage straight from agendas,
    // scan a wider sample across its working views to confirm whether data-
    // center matters are machine-readable — i.e. whether the phrase "data
    // center" appears in the agenda text, and what case codes look like.
    if (dryRun && src.granicusPrimary && src.granicus) {
      const codeRe = /\b[A-Z]{2,5}[- ]?\d{4}[- ]?\d{1,6}\b/g;
      const views = [...new Set([src.granicus.currentViewId, ...src.granicus.viewIds])];
      const seenLinks = new Set<string>();
      const probe: Record<string, unknown>[] = [];
      let scanned = 0;
      for (const v of views) {
        if (scanned >= 12) break;
        const r = await fetchText(`${src.granicus.base}/ViewPublisherRSS.php?view_id=${v}&mode=agendas`, 9000);
        for (const it of (r.text ? parseRss(r.text) : []).slice(0, 6)) {
          if (scanned >= 12 || !it.link || seenLinks.has(it.link)) continue;
          seenLinks.add(it.link);
          scanned++;
          const probeUrl = src.generatedAgenda
            ? it.link.replace("/AgendaViewer.php", "/GeneratedAgendaViewer.php")
            : it.link;
          const a = await fetchText(probeUrl, 8000);
          const txt = a.text ? htmlToText(a.text) : "";
          const dc = /data\s?cent(?:er|re)/i.exec(txt);
          probe.push({
            view_id: v,
            title: it.title,
            body: bodyOf(it.title),
            date: parseTitleDate(it.title),
            len: txt.length,
            dcMention: !!dc,
            dcSnippet: dc ? txt.slice(Math.max(0, dc.index - 60), dc.index + 100) : "",
            codes: [...new Set([...txt.matchAll(codeRe)].map((m) => m[0]))].slice(0, 12),
          });
        }
      }
      report.push({ source: src.slug, granicusPrimaryProbe: probe });
    }

    // v2 discovery: probe Granicus agenda feeds to find which view carries the
    // PC/BOS public-hearing agendas and what the agenda links look like.
    if (dryRun && src.granicus && !src.granicusPrimary) {
      const g: Record<string, unknown>[] = [];
      let primaryItems: { title: string; link: string | null }[] = [];
      for (const v of src.granicus.viewIds) {
        const url = `${src.granicus.base}/ViewPublisherRSS.php?view_id=${v}&mode=agendas`;
        const r = await fetchText(url, 8000);
        const items = r.text ? parseRss(r.text) : [];
        g.push({
          view_id: v,
          status: r.status,
          items: items.length,
          sample: items.slice(0, 5).map((i) => ({ title: i.title, link: i.link, pubDate: i.pubDate })),
          err: r.error,
        });
        if (!primaryItems.length && items.length) primaryItems = items;
      }
      // Validate agenda scanning: fetch a few agendas via both viewer endpoints
      // and report which one yields scannable text + data-center hits.
      const agendaScan: Record<string, unknown>[] = [];
      for (const it of primaryItems.slice(0, 3)) {
        if (!it.link) continue;
        const genUrl = it.link.replace("/AgendaViewer.php", "/GeneratedAgendaViewer.php");
        const [a, b] = await Promise.all([fetchText(it.link, 8000), fetchText(genUrl, 8000)]);
        const at = a.text ? htmlToText(a.text) : "";
        const bt = b.text ? htmlToText(b.text) : "";
        const snip = (txt: string) => {
          const m = /data\s?cent(?:er|re)/i.exec(txt);
          if (!m) return "";
          return txt.slice(Math.max(0, m.index - 80), m.index + 160);
        };
        agendaScan.push({
          title: it.title,
          agendaViewer: { status: a.status, len: at.length, dcHits: matchDataCenter(at) },
          generated: { status: b.status, len: bt.length, dcHits: matchDataCenter(bt), snippet: snip(bt) },
          dcItems: extractDcItems(at.length >= bt.length ? at : bt),
        });
      }
      report.push({ source: src.slug, granicus: g, agendaScan });
    }

    // v2 enrichment: match each staged hearing to its Granicus agenda by date +
    // body, scan for data-center items, and rewrite the candidate with the
    // specific applications. Only touches not-yet-enriched pending_review rows,
    // so it's idempotent and never clobbers an admin edit.
    if (!dryRun && src.granicus) {
      // Gather public-hearing agenda items across ALL configured views and dedup
      // by link. Upcoming agendas live in an event-based view (event_id links),
      // not the "past meetings" view, so scanning only one view misses them.
      type AgItem = { link: string; body: "pc" | "bos"; date: YMD };
      const views = [...new Set([src.granicus.currentViewId, ...src.granicus.viewIds])];
      const seen = new Set<string>();
      const items: AgItem[] = [];
      for (const v of views) {
        const feedUrl = `${src.granicus.base}/ViewPublisherRSS.php?view_id=${v}&mode=agendas`;
        const r = await fetchText(feedUrl, 9000);
        for (const it of r.text ? parseRss(r.text) : []) {
          const body = bodyOf(it.title);
          const date = parseTitleDate(it.title);
          if (!it.link || !body || !date || !/public hearing/i.test(it.title)) continue;
          if (seen.has(it.link)) continue;
          seen.add(it.link);
          items.push({ link: it.link, body, date });
        }
      }

      // Enrich ingest-sourced hearings that haven't been matched to a specific
      // agenda yet — whether still in review or already published with a generic
      // title. source='ingest:*' keeps this away from hand-authored admin rows.
      const { data: cands } = await admin
        .from("civic_events")
        .select("id,title,starts_at,source_url,status")
        .eq("source", `ingest:${src.slug}`)
        .in("status", ["pending_review", "scheduled"])
        .gte("starts_at", new Date().toISOString());
      let enriched = 0;
      for (const c of (cands ?? []) as { id: string; title: string; starts_at: string; source_url: string | null; status: string }[]) {
        if (c.source_url && /AgendaViewer/i.test(c.source_url)) continue; // already enriched
        const cb = bodyOf(c.title);
        const cd = easternYMD(c.starts_at);
        if (!cb || !cd) continue;
        const match = items.find((it) => it.body === cb && sameYMD(it.date, cd));
        if (!match) continue;
        const a = await fetchText(
          src.generatedAgenda ? match.link.replace("/AgendaViewer.php", "/GeneratedAgendaViewer.php") : match.link,
          8000
        );
        const dcItems = a.text ? extractDcItems(htmlToText(a.text)) : [];
        if (!dcItems.length) continue;
        const label = src.bodyLabels[cb];
        const codes = dcItems.filter((x) => /^[A-Z]{2,5}[-\s]?\d{4}/.test(x)).slice(0, 3);
        const title = codes.length
          ? `${label} — data-center hearing (${codes.join(", ")})`
          : `${label} — data-center public hearing`;
        await admin
          .from("civic_events")
          .update({
            title: title.slice(0, 200),
            description: `On the agenda: ${dcItems.join("; ")}. Auto-detected from the county agenda${c.status === "pending_review" ? " — verify and confirm to publish" : "; confirm the exact item and time on the county calendar"}.`.slice(0, 1000),
            source_url: match.link,
            updated_at: new Date().toISOString(),
          })
          .eq("id", c.id);
        enriched++;
      }
      report.push({ source: src.slug, agendaItems: items.length, enrichedFromAgenda: enriched });
    }
  }

  return NextResponse.json({ ok: true, dryRun, totalStaged, sources: report });
}
