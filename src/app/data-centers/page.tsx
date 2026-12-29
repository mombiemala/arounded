import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import { HeroDecor } from "@/src/components/Decor";
import { getCountyStats } from "@/lib/counties";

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
  const counties = await getCountyStats();
  const withData = counties.filter((c) => c.total > 0);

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
            Pick yours to see each site and the decisions shaping it — or{" "}
            <Link href="/near" className="text-brand hover:text-brand-strong underline underline-offset-2">check a specific address</Link>.
          </p>
        </div>
      </header>

      <main className={`${wrap} py-12`}>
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
          counties assigned by U.S. Census geography. See{" "}
          <Link href="/methodology" className="text-brand hover:text-brand-strong underline underline-offset-2">methodology</Link>.
        </p>
      </main>

      <Footer />
    </div>
  );
}
