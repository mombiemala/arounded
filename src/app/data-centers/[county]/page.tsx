import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import { HeroDecor } from "@/src/components/Decor";
import {
  getCountyStats,
  getCountyBySlug,
  getCountyFacilities,
  statusLabel,
} from "@/lib/counties";
import { fmtMw, fmtSqft, estWaterRange } from "@/lib/dcScale";

// Refresh counts hourly; the underlying data updates daily via cron.
export const revalidate = 3600;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://arounded.heykamala.com").replace(/\/$/, "");

const eyebrow = "font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3";
const wrap = "max-w-3xl mx-auto px-4 sm:px-6 lg:px-8";

// Pre-render the busiest counties; any other tagged county still renders on demand.
export async function generateStaticParams() {
  const stats = await getCountyStats();
  return stats.slice(0, 15).map((c) => ({ county: c.slug }));
}

type Params = { params: Promise<{ county: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { county: slug } = await params;
  const c = await getCountyBySlug(slug);
  if (!c) return { title: "Data centers by county" };

  const place = `${c.county}, ${c.state}`;
  const bits: string[] = [];
  if (c.proposed) bits.push(`${c.proposed} proposed`);
  if (c.construction) bits.push(`${c.construction} under construction`);
  if (c.operating) bits.push(`${c.operating} operating`);
  const breakdown = bits.length ? ` — ${bits.join(", ")}` : "";

  const title = `Data centers in ${place}`;
  const description = `${c.total} data center${c.total === 1 ? "" : "s"} in ${place}${breakdown}. See each site's status, the local decisions shaping them, and what's near any address. Every source named.`;
  return {
    title,
    description,
    alternates: { canonical: `/data-centers/${slug}` },
    openGraph: { title: `${title} — Arounded`, description, type: "website" },
    twitter: { card: "summary_large_image", title: `${title} — Arounded`, description },
  };
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <div className="font-display text-4xl sm:text-5xl font-extrabold text-ink tabular-nums">{n}</div>
      <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">{label}</div>
    </div>
  );
}

export default async function CountyPage({ params }: Params) {
  const { county: slug } = await params;
  const c = await getCountyBySlug(slug);
  if (!c) notFound();

  const facilities = await getCountyFacilities(c.state, c.county);
  const place = `${c.county}, ${c.state}`;

  // Capacity (MW) and footprint (sq ft) are sourced facts, aggregated from the
  // sites that report them (not every site does). Cancelled sites are excluded.
  const active = facilities.filter((f) => f.status !== "cancelled");
  const totalMw = active.reduce((s, f) => s + (f.capacity_mw ?? 0), 0);
  const mwSites = active.filter((f) => (f.capacity_mw ?? 0) > 0).length;
  const totalSqft = active.reduce((s, f) => s + (f.size_sqft ?? 0), 0);
  const sqftSites = active.filter((f) => (f.size_sqft ?? 0) > 0).length;
  const mwLabel = fmtMw(totalMw);
  const sqftLabel = fmtSqft(totalSqft);
  const waterLabel = estWaterRange(totalMw);
  const hasScale = Boolean(mwLabel || sqftLabel);
  const mapHref =
    c.avg_lat != null && c.avg_lng != null ? `/map?lat=${c.avg_lat}&lng=${c.avg_lng}` : "/map";

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Dataset",
        name: `Data centers in ${place}`,
        description: `A sourced inventory of ${c.total} data centers in ${place}, by status (proposed, under construction, operating).`,
        url: `${SITE_URL}/data-centers/${slug}`,
        isAccessibleForFree: true,
        creator: { "@id": `${SITE_URL}/#org` },
        spatialCoverage: { "@type": "Place", name: place },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Data centers by county", item: `${SITE_URL}/data-centers` },
          { "@type": "ListItem", position: 2, name: place, item: `${SITE_URL}/data-centers/${slug}` },
        ],
      },
    ],
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="relative overflow-hidden border-b border-line">
        <HeroDecor />
        <div className={`${wrap} py-14 relative`}>
          <div className={eyebrow}>
            <Link href="/data-centers" className="hover:text-brand">Data centers by county</Link>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold leading-tight">
            Data centers in {place}
          </h1>
          <p className="mt-4 text-ink-soft max-w-2xl leading-relaxed">
            {c.total} known data center{c.total === 1 ? "" : "s"} in {place}, by status. Data centers
            via <a href="https://www.fractracker.org/data-centers/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">FracTracker</a>;
            counties assigned by U.S. Census geography. See{" "}
            <Link href="/methodology" className="text-brand hover:text-brand-strong underline underline-offset-2">methodology</Link>.
          </p>
        </div>
      </header>

      <main className={`${wrap} py-12`}>
        <div className="grid grid-cols-3 gap-6 max-w-md">
          <Stat n={c.proposed} label="Proposed" />
          <Stat n={c.construction} label="Under construction" />
          <Stat n={c.operating} label="Operating" />
        </div>

        <div className="flex flex-wrap gap-3 mt-8">
          <Link href={mapHref} className="px-4 py-2 rounded-lg bg-brand text-brand-ink text-sm font-medium hover:bg-brand-strong transition-colors">
            Explore {c.county} on the map
          </Link>
          <Link href="/near" className="px-4 py-2 rounded-lg border-2 border-ink text-sm font-medium hover:bg-hover transition-colors">
            Check your address
          </Link>
          <Link href="/decisions" className="px-4 py-2 rounded-lg border border-line text-sm hover:border-ink transition-colors">
            Upcoming decisions
          </Link>
        </div>

        {hasScale && (
          <section className="mt-12 border-t border-line pt-8">
            <h2 className="font-display text-2xl font-bold mb-2">Scale &amp; resources</h2>
            <p className="text-sm text-ink-soft max-w-2xl leading-relaxed mb-6">
              Totals across the sites that report a figure — not every site does, so treat these as
              a floor, not a full count.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {mwLabel && (
                <div className="rounded-xl border border-line p-4">
                  <div className="font-display text-3xl font-extrabold text-ink tabular-nums">{mwLabel}</div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                    Power capacity
                  </div>
                  <p className="text-xs text-ink-faint mt-2 leading-relaxed">
                    Across {mwSites} site{mwSites === 1 ? "" : "s"} reporting a capacity figure.
                  </p>
                </div>
              )}
              {sqftLabel && (
                <div className="rounded-xl border border-line p-4">
                  <div className="font-display text-3xl font-extrabold text-ink tabular-nums">{sqftLabel}</div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                    Building footprint
                  </div>
                  <p className="text-xs text-ink-faint mt-2 leading-relaxed">
                    Across {sqftSites} site{sqftSites === 1 ? "" : "s"} reporting floor area.
                  </p>
                </div>
              )}
              {waterLabel && (
                <div className="rounded-xl border border-line p-4">
                  <div className="font-display text-3xl font-extrabold text-ink tabular-nums">{waterLabel}</div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                    Est. cooling water
                  </div>
                  <p className="text-xs text-ink-faint mt-2 leading-relaxed">
                    A rough estimate, not a reported figure — derived from power capacity at
                    ~0.5–1.8 L/kWh, assuming continuous operation. Real use varies widely with
                    cooling design.
                  </p>
                </div>
              )}
            </div>
            <p className="text-xs text-ink-faint mt-4 leading-relaxed">
              Capacity and footprint are drawn from{" "}
              <a href="https://www.fractracker.org/data-centers/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">FracTracker</a>{" "}
              site notes where reported. Water is an order-of-magnitude estimate for context only.
            </p>
          </section>
        )}

        {facilities.length > 0 && (
          <section className="mt-12 border-t border-line pt-8">
            <h2 className="font-display text-2xl font-bold mb-5">Every known site</h2>
            <ul className="divide-y divide-line">
              {facilities.map((f) => {
                const mw = fmtMw(f.capacity_mw);
                const sqft = fmtSqft(f.size_sqft);
                const meta = [mw, sqft].filter(Boolean).join(" · ");
                return (
                  <li key={f.id} className="py-3 flex items-center justify-between gap-4">
                    <span className="min-w-0">
                      <span className="text-sm block truncate">{f.name || "Unnamed data center"}</span>
                      {meta && (
                        <span className="font-mono text-[11px] text-ink-faint tabular-nums">{meta}</span>
                      )}
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint shrink-0">
                      {statusLabel(f.status)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <p className="mt-12 text-sm text-ink-faint leading-relaxed">
          Counts reflect sites currently in Arounded&apos;s data and can lag real-world changes.
          Always confirm specifics with the county. Want alerts when something changes in {c.county}?{" "}
          <Link href="/near" className="text-brand hover:text-brand-strong underline underline-offset-2">Save an address.</Link>
        </p>
      </main>

      <Footer />
    </div>
  );
}
