import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import SourceLink from "@/src/components/SourceLink";
import { HeroDecor } from "@/src/components/Decor";

export const metadata: Metadata = {
  title: "About",
  description:
    "Arounded is a free, independent tool that maps what's physically around an address — data centers, the power grid, air, and the local decisions that change them — with every source named.",
  alternates: { canonical: "/about" },
};

const eyebrow = "font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3";
const wrap = "max-w-3xl mx-auto px-4 sm:px-6 lg:px-8";
const section = "py-16 border-t border-line";

const LAYERS = [
  {
    t: "Data centers",
    src: <SourceLink href="https://www.fractracker.org/data-centers/" label="FracTracker" />,
    d: "Proposed, under construction, and operating sites, by status — and browsable by county.",
  },
  {
    t: "Local decisions",
    src: <>County agendas (Granicus) &amp; community reports</>,
    d: "Public hearings, board votes, and comment deadlines on data-center projects — so you can weigh in before approvals.",
  },
  {
    t: "Power grid",
    src: (
      <>
        <SourceLink href="https://hifld-geoplatform.hub.arcgis.com/" label="HIFLD" /> &amp;{" "}
        <SourceLink href="https://www.pecva.org/" label="PEC" />
      </>
    ),
    d: "Substations, transmission lines, and proposed grid infrastructure.",
  },
  {
    t: "County zoning",
    src: <>Loudoun, Prince William &amp; Fairfax County GIS</>,
    d: "Parcels and the zoning that says where data centers can be built.",
  },
  {
    t: "Air & smoke",
    src: (
      <>
        <SourceLink href="https://open-meteo.com/en/docs" label="Open-Meteo" />,{" "}
        <SourceLink href="https://openaq.org/" label="OpenAQ" /> &amp;{" "}
        <SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA HMS" />
      </>
    ),
    d: "AQI, PM2.5, monitoring stations, and daily satellite wildfire smoke.",
  },
  {
    t: "Facilities & generators",
    src: (
      <>
        <SourceLink href="https://www.epa.gov/frs" label="EPA FRS" /> &amp;{" "}
        <SourceLink href="https://www.deq.virginia.gov/" label="Virginia DEQ" />
      </>
    ),
    d: "Regulated sites nearby and backup-generator air permits.",
  },
];

const PRINCIPLES = [
  {
    t: "Transparent by default",
    d: (
      <>
        Every layer names its source so you can check it yourself. See the{" "}
        <Link href="/methodology" className="text-brand hover:text-brand-strong underline underline-offset-2">methodology</Link>.
      </>
    ),
  },
  {
    t: "Free and open access",
    d: "The core map is free, with no account required to explore.",
  },
  {
    t: "Built for action",
    d: (
      <>
        Awareness is only useful if you can act on it. Save a place for{" "}
        <Link href="/decisions" className="text-brand hover:text-brand-strong underline underline-offset-2">decision alerts</Link>,
        or get email updates without an account — and when a hearing comes up, draft a public comment
        in your own words right from the decision.
      </>
    ),
  },
  {
    t: "Privacy-respecting",
    d: (
      <>
        We don&apos;t sell your data or track you across the web. Read our{" "}
        <Link href="/privacy" className="text-brand hover:text-brand-strong underline underline-offset-2">privacy policy</Link>.
      </>
    ),
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />

      <div className="relative overflow-hidden">
        <HeroDecor variant="rings" />
        <div className={`${wrap} relative py-16`}>
        {/* Header */}
        <div className={eyebrow}>About Arounded</div>
        <h1 className="text-5xl sm:text-6xl font-black uppercase tracking-tight leading-[0.9] mb-5">
          A clearer view of what&apos;s around you
        </h1>
        <p className="text-lg opacity-85 leading-relaxed max-w-2xl">
          Arounded is a free, independent map of what&apos;s physically going up around an address —
          data centers, the power grid that feeds them, air and smoke, and the local decisions that
          approve them — drawn from public sources you can verify, so you hear about a change while
          you can still weigh in.
        </p>

        {/* Why it exists */}
        <section className={`${section} mt-6`}>
          <div className={eyebrow}>Why it exists</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-6">
            Named facts, not a black-box score
          </h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl">
            <p>
              The data-center build-out is reshaping whole regions — starting with Virginia&apos;s
              corridor in Loudoun, Prince William, and Fairfax — and most of it is decided at local
              hearings few people hear about until the approvals are already in place.
            </p>
            <p>
              Arounded puts the actual, sourced facts around an address in one place: what&apos;s
              proposed and operating, the grid and zoning behind it, the air around it, and the{" "}
              <Link href="/decisions" className="text-brand hover:text-brand-strong underline underline-offset-2">upcoming decisions</Link>{" "}
              you can still shape. Save a place and we&apos;ll email you when something changes nearby.
              Browse <Link href="/data-centers" className="text-brand hover:text-brand-strong underline underline-offset-2">data centers by county</Link>,
              or see the{" "}
              <Link href="/changes" className="text-brand hover:text-brand-strong underline underline-offset-2">change log</Link>{" "}
              of what moved and when.
            </p>
          </div>
        </section>

        {/* What's on the map */}
        <section className={section}>
          <div className={eyebrow}>The layers</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-8">What&apos;s on the map</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7">
            {LAYERS.map((l) => (
              <div key={l.t} className="border-t border-line pt-4">
                <h3 className="font-semibold mb-1">{l.t}</h3>
                <div className="text-xs opacity-70 mb-1.5">{l.src}</div>
                <p className="text-sm opacity-75 leading-relaxed">{l.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Principles */}
        <section className={section}>
          <div className={eyebrow}>What we stand for</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-8">Our principles</h2>
          <div className="divide-y divide-line border-t border-line max-w-2xl">
            {PRINCIPLES.map((p) => (
              <div key={p.t} className="grid sm:grid-cols-[220px_1fr] gap-1 sm:gap-6 py-5">
                <h3 className="font-semibold flex items-start gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-brand mt-1.5 shrink-0" />
                  {p.t}
                </h3>
                <p className="text-sm opacity-75 leading-relaxed">{p.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Disclaimer + CTA */}
        <div className="pt-10 border-t border-line">
          <p className="text-sm opacity-60 leading-relaxed max-w-2xl border-l-2 border-line pl-4 mb-8">
            Arounded provides informational environmental signals. It is not medical advice and not an
            emergency alert system. For urgent health or safety decisions, use official local and
            federal guidance.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <Link
              href="/map"
              className="px-6 py-3 bg-brand text-brand-ink rounded-lg font-medium hover:bg-brand-strong transition-colors text-center"
            >
              Explore the map
            </Link>
            <Link
              href="/changes"
              className="px-6 py-3 border border-line rounded-lg font-medium hover:border-brand/60 hover:text-brand transition-colors text-center"
            >
              See what&apos;s changed
            </Link>
          </div>
        </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
