import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import { HeroDecor } from "@/src/components/Decor";
import { getBiggestDataCenters, statusLabel } from "@/lib/counties";
import { fmtMw, fmtSqft } from "@/lib/dcScale";

// Refresh hourly; underlying data updates daily via cron.
export const revalidate = 3600;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://arounded.heykamala.com").replace(/\/$/, "");

const eyebrow = "font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3";
const wrap = "max-w-3xl mx-auto px-4 sm:px-6 lg:px-8";

const LIMIT = 50;

export const metadata: Metadata = {
  title: "The biggest data-center build-outs",
  description:
    "The largest data centers in the U.S. by reported power capacity — overwhelmingly proposed and under construction. See each one's capacity, footprint, status, and county, with every source named.",
  alternates: { canonical: "/data-centers/biggest" },
  openGraph: {
    title: "The biggest data-center build-outs — Arounded",
    description:
      "The largest data centers in the U.S. by reported power capacity, mostly still proposed. Capacity, footprint, status, and county for each.",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

// A muted status dot so the list reads at a glance without shouting.
const STATUS_DOT: Record<string, string> = {
  operational: "#b7a582",
  construction: "#cf7d4a",
  expanding: "#cf7d4a",
  proposed: "#ecab3f",
};

export default async function BiggestDataCentersPage() {
  const sites = await getBiggestDataCenters(LIMIT);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ItemList",
        name: "Biggest U.S. data centers by reported capacity",
        url: `${SITE_URL}/data-centers/biggest`,
        numberOfItems: sites.length,
        itemListElement: sites.slice(0, 25).map((s, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: s.name || "Data center",
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Data centers by county", item: `${SITE_URL}/data-centers` },
          { "@type": "ListItem", position: 2, name: "Biggest build-outs", item: `${SITE_URL}/data-centers/biggest` },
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
            The biggest build-outs
          </h1>
          <p className="mt-4 text-ink-soft max-w-2xl leading-relaxed">
            The largest data centers Arounded tracks, ranked by reported power capacity. Most of the
            giants on this list are <em>proposed</em> or under construction, not yet running — a
            measure of how big the buildout could get, not what&apos;s drawing power today. Each links
            to its county.
          </p>
        </div>
      </header>

      <main className={`${wrap} py-12`}>
        {sites.length === 0 ? (
          <p className="text-ink-soft">Capacity data is being assembled — check back shortly.</p>
        ) : (
          <ol className="divide-y divide-line">
            {sites.map((s, i) => {
              const mw = fmtMw(s.capacity_mw);
              const sqft = fmtSqft(s.size_sqft);
              const dot = STATUS_DOT[s.status ?? ""] ?? "#9a917b";
              return (
                <li key={s.id} className="py-4 flex items-start gap-4">
                  <span className="font-display text-xl font-extrabold text-ink-faint tabular-nums w-8 shrink-0 pt-0.5">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-snug">{s.name || "Unnamed data center"}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-faint">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dot }} />
                        {statusLabel(s.status)}
                      </span>
                      {s.slug && s.county ? (
                        <Link href={`/data-centers/${s.slug}`} className="text-brand/90 hover:text-brand underline underline-offset-2">
                          {s.county}, {s.state}
                        </Link>
                      ) : s.state ? (
                        <span>{s.state}</span>
                      ) : null}
                      {sqft && <span className="tabular-nums">{sqft}</span>}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block font-display text-2xl font-extrabold text-ink tabular-nums">{mw}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">capacity</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        <p className="mt-10 text-sm text-ink-faint leading-relaxed">
          Capacity is a sourced figure read from{" "}
          <a href="https://www.fractracker.org/data-centers/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">FracTracker</a>{" "}
          site notes (the conservative low end of any reported range); sites that don&apos;t report a
          capacity aren&apos;t ranked here. A proposed project is not a built one — many never get
          approved. Check a specific address on{" "}
          <Link href="/near" className="text-brand hover:text-brand-strong underline underline-offset-2">the address page</Link>{" "}
          or browse{" "}
          <Link href="/data-centers" className="text-brand hover:text-brand-strong underline underline-offset-2">every county</Link>.
        </p>
      </main>

      <Footer />
    </div>
  );
}
