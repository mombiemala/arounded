import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import { HeroDecor } from "@/src/components/Decor";
import { getCountyStats, getCountyCapacity } from "@/lib/counties";
import { fmtMw, fmtSqft } from "@/lib/dcScale";

export const revalidate = 3600;

const eyebrow = "font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3";
const wrap = "max-w-4xl mx-auto px-4 sm:px-6 lg:px-8";

export const metadata: Metadata = {
  title: "Data centers by county",
  description:
    "Browse data centers by county — how many are proposed, under construction, and operating near you, with every source named. Start with the Virginia data-center corridor.",
  alternates: { canonical: "/data-centers" },
};

export default async function DataCentersIndex() {
  const [counties, capMap] = await Promise.all([getCountyStats(), getCountyCapacity()]);
  const withData = counties.filter((c) => c.total > 0);

  // Corridor-wide scale, summed from the sites that report each figure.
  const trackedSites = counties.reduce((s, c) => s + c.total, 0);
  let totalMw = 0, mwSites = 0, totalSqft = 0, sqftSites = 0;
  for (const cap of capMap.values()) {
    totalMw += cap.total_mw;
    mwSites += cap.mw_sites;
    totalSqft += cap.total_sqft;
    sqftSites += cap.sqft_sites;
  }
  const mwLabel = fmtMw(totalMw);
  const sqftLabel = fmtSqft(totalSqft);

  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />

      <header className="relative overflow-hidden border-b border-line">
        <HeroDecor />
        <div className={`${wrap} py-14 relative`}>
          <div className={eyebrow}>Data centers by county</div>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold leading-tight">
            Where the data centers are
          </h1>
          <p className="mt-4 text-ink-soft max-w-2xl leading-relaxed">
            Counties ranked by how many data centers are proposed, under construction, or operating.
            Pick yours to see each site and the decisions shaping it — see{" "}
            <Link href="/data-centers/biggest" className="text-brand hover:text-brand-strong underline underline-offset-2">the biggest build-outs</Link>, or{" "}
            <Link href="/near" className="text-brand hover:text-brand-strong underline underline-offset-2">check a specific address</Link>.
          </p>
        </div>
      </header>

      <main className={`${wrap} py-12`}>
        {trackedSites > 0 && (
          <div className="mb-10 grid grid-cols-2 sm:grid-cols-4 gap-5 border-b border-line pb-8">
            <div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold text-ink tabular-nums">
                {trackedSites.toLocaleString()}
              </div>
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                Sites tracked
              </div>
            </div>
            <div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold text-ink tabular-nums">
                {withData.length.toLocaleString()}
              </div>
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                Counties
              </div>
            </div>
            {mwLabel && (
              <div>
                <div className="font-display text-3xl sm:text-4xl font-extrabold text-ink tabular-nums">{mwLabel}</div>
                <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                  Reported capacity
                </div>
                <div className="text-[11px] text-ink-faint mt-0.5">incl. proposed · {mwSites} sites</div>
              </div>
            )}
            {sqftLabel && (
              <div>
                <div className="font-display text-3xl sm:text-4xl font-extrabold text-ink tabular-nums">{sqftLabel}</div>
                <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint mt-1">
                  Reported footprint
                </div>
                <div className="text-[11px] text-ink-faint mt-0.5">{sqftSites.toLocaleString()} sites</div>
              </div>
            )}
          </div>
        )}
        {withData.length === 0 ? (
          <p className="text-ink-soft">County data is being assembled — check back shortly.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {withData.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/data-centers/${c.slug}`}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-4 hover:border-ink hover:bg-hover transition-colors"
                >
                  <div>
                    <div className="font-medium group-hover:text-brand transition-colors">
                      {c.county}, {c.state}
                    </div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-faint mt-1">
                      {[
                        c.proposed ? `${c.proposed} proposed` : null,
                        c.construction ? `${c.construction} building` : null,
                        c.operating ? `${c.operating} operating` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || `${c.total} total`}
                    </div>
                    {(() => {
                      const mw = fmtMw(capMap.get(c.slug)?.total_mw);
                      return mw ? (
                        <div className="font-mono text-[11px] text-ink-faint tabular-nums mt-0.5">{mw} reported</div>
                      ) : null;
                    })()}
                  </div>
                  <span className="font-display text-3xl font-extrabold tabular-nums shrink-0">{c.total}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-10 text-sm text-ink-faint leading-relaxed">
          Data centers via{" "}
          <a href="https://www.fractracker.org/data-centers/" target="_blank" rel="noopener noreferrer" className="text-brand/90 hover:text-brand underline underline-offset-2">FracTracker</a>;
          counties assigned by U.S. Census geography. Capacity and footprint are read from source
          notes where reported, so totals are a floor, not a full count. See{" "}
          <Link href="/methodology" className="text-brand hover:text-brand-strong underline underline-offset-2">methodology</Link>.
        </p>
      </main>

      <Footer />
    </div>
  );
}
