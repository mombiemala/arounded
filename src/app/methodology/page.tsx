import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import SourceLink from "@/src/components/SourceLink";
import { HeroDecor } from "@/src/components/Decor";

export const metadata: Metadata = {
  title: "Methodology & sources",
  description:
    "Where Arounded's data comes from and how it's assembled — data centers, power lines and substations, generator permits, county parcels and zoning, air quality, and local hearings. Every layer, with its source.",
  alternates: { canonical: "/methodology" },
};

const eyebrow = "font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3";
const wrap = "max-w-3xl mx-auto px-4 sm:px-6 lg:px-8";
const section = "py-14 border-t border-line";
const LAST_UPDATED = "December 2026";

const LAYERS = [
  {
    t: "Data centers",
    src: <SourceLink href="https://www.fractracker.org/data-centers/" label="FracTracker" />,
    d: "Proposed to operating, by status.",
  },
  {
    t: "Data centers (county)",
    src: <SourceLink href="https://geohub-loudoungis.opendata.arcgis.com/" label="Loudoun County" />,
    d: "Official parcels — existing & proposed, with square footage.",
  },
  {
    t: "Data-center zoning",
    src: <SourceLink href="https://logis.loudoun.gov/" label="Loudoun County" />,
    d: "Districts where a data center can be approved (SPEX).",
  },
  {
    t: "Power grid",
    src: <SourceLink href="https://hifld-geoplatform.hub.arcgis.com/" label="HIFLD" />,
    d: "Transmission lines and existing substations.",
  },
  {
    t: "Proposed grid",
    src: <SourceLink href="https://www.pecva.org/" label="PEC" />,
    d: "Proposed substations and transmission routes.",
  },
  {
    t: "Backup generators",
    src: <SourceLink href="https://www.deq.virginia.gov/" label="Virginia DEQ" />,
    d: "Permitted diesel fleets and NO₂, via PEC.",
  },
  {
    t: "Power plants",
    src: <SourceLink href="https://www.openstreetmap.org/" label="OpenStreetMap" />,
    d: "Generation sites, via Overpass.",
  },
  {
    t: "EPA facilities",
    src: <SourceLink href="https://www.epa.gov/frs" label="EPA FRS" />,
    d: "Regulated sites, searched on demand.",
  },
  {
    t: "Resident reports",
    src: "Community, moderated",
    d: "Anonymous first-hand impacts near data centers.",
  },
  {
    t: "Air + weather",
    src: <SourceLink href="https://open-meteo.com/en/docs/air-quality-api" label="Open-Meteo" />,
    d: "AQI, PM2.5, and current conditions.",
  },
  {
    t: "Air-quality stations",
    src: <SourceLink href="https://openaq.org/" label="OpenAQ" />,
    d: "Real-world monitoring locations.",
  },
  {
    t: "Smoke",
    src: <SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA" />,
    d: "Daily satellite plume polygons.",
  },
];

const FREQUENCY = [
  { t: "Smoke layer", d: <>Refreshed daily (<SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA" /> daily plume update).</> },
  { t: "Saved-place history", d: "Logged once per day for your saved places." },
  { t: "Data centers", d: <>Refreshed weekly from <SourceLink href="https://www.fractracker.org/data-centers/" label="FracTracker" />.</> },
  { t: "Resident reports", d: "Published live once a report clears moderation." },
  { t: "County layers", d: <>Data centers, substations, and zoning fetched on demand from <SourceLink href="https://geohub-loudoungis.opendata.arcgis.com/" label="Loudoun County GIS" />.</> },
  { t: "Grid & proposed infrastructure", d: <>Lines, substations, routes, and generator permits fetched on demand (<SourceLink href="https://hifld-geoplatform.hub.arcgis.com/" label="HIFLD" />, <SourceLink href="https://www.pecva.org/" label="PEC" />, <SourceLink href="https://www.deq.virginia.gov/" label="Virginia DEQ" />).</> },
  { t: "EPA, power plants, air stations", d: "Fetched on demand for the area you're viewing." },
  { t: "Air + weather conditions", d: <>Fetched on demand when you view a location (<SourceLink href="https://open-meteo.com/en/docs" label="Open-Meteo" />).</> },
];

export default function MethodologyPage() {
  return (
    <div className="min-h-screen bg-ground text-ink relative overflow-hidden">
      <Navigation />
      <HeroDecor variant="contours" />

      <div className={`${wrap} relative py-16`}>
        {/* Header */}
        <div className={eyebrow}>Methodology</div>
        <h1 className="text-5xl sm:text-6xl font-black uppercase tracking-tight leading-[0.9] mb-3">
          How the map is built
        </h1>
        <p className="text-sm opacity-80">Last updated: {LAST_UPDATED}</p>

        {/* The short version — prose, not a box */}
        <div className="mt-10 max-w-2xl">
          <p className="text-lg opacity-85 leading-relaxed">
            Arounded is a free, transparent map of what&apos;s around the places you care about —
            the data centers and power grid reshaping Loudoun and Prince William, the air and smoke
            overhead, and the civic decisions behind it all. We use public data, name every source,
            and would rather say &quot;unknown&quot; than guess.
          </p>
          <p className="mt-4 opacity-80 leading-relaxed border-l-2 border-line pl-4">
            For anything urgent — health, evacuation, an emergency — follow your official alerts
            first. Arounded is for context and patterns, not split-second calls.
          </p>
        </div>

        {/* Sources at a glance — hairline columns */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-7">
          {LAYERS.map((l) => (
            <div key={l.t} className="border-t border-line pt-4">
              <h3 className="font-semibold mb-1">{l.t}</h3>
              <div className="text-xs opacity-80 mb-1.5">{l.src}</div>
              <p className="text-sm opacity-75 leading-relaxed">{l.d}</p>
            </div>
          ))}
        </div>

        {/* What Arounded shows */}
        <section className={`${section} mt-4`}>
          <div className={eyebrow}>The idea</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">What Arounded shows</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl">
            <p>
              Arounded helps you understand what&apos;s happening around a location — and what&apos;s been
              happening over time. Instead of only showing &quot;right now,&quot; it&apos;s built to surface
              patterns: the data centers proposed near you, the substations and transmission lines being
              built to feed them, the diesel backup they run on, and the smoke and air-quality days that
              stack up over a month.
            </p>
            <p>
              Enter an address and the{" "}
              <Link href="/near" className="text-brand hover:text-brand-strong underline underline-offset-2">address scorecard</Link>{" "}
              pulls all of it together into one shareable page — the named facts within a few miles, not a
              predictive risk score. The{" "}
              <Link href="/map" className="text-brand hover:text-brand-strong underline underline-offset-2">map</Link>{" "}
              lets you toggle each layer on its own. We pull from public sources and, in a few places,
              compute simple derived signals (like a &quot;smoke day,&quot; or a heat view of data-center
              density) to make patterns easier to read.
            </p>
          </div>
        </section>

        {/* Data centers */}
        <section className={section}>
          <div className={eyebrow}>Two views</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-8">Data centers</h2>

          <div className="space-y-8 max-w-2xl">
            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Regional tracker</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://www.fractracker.org/data-centers/" label="FracTracker Alliance U.S. Data Centers Tracker" />
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                Our wide-area layer comes from <SourceLink href="https://www.fractracker.org/data-centers/" label="FracTracker Alliance" />&apos;s open tracker, which
                documents proposed, approved/under-construction, expanding, and operating sites across the
                country. Points are color-coded by status, and where available we show the operator, power
                demand (MW), cooling, size, and whether community opposition has been reported. Refreshed
                weekly. A <span className="font-medium">heat view</span> renders the density of these sites
                so clusters stand out at a glance; it fades out as you zoom in to the individual points.
              </p>
              <p className="text-xs opacity-80 mt-2">
                Notes: the tracker is a documentation effort, so some fields are incomplete and locations may
                be approximate for early-stage projects. FracTracker data is used here under its
                non-commercial terms with attribution.
              </p>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Loudoun County parcels (official)</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://geohub-loudoungis.opendata.arcgis.com/" label="Loudoun County GIS — Data Center Parcels" />
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                For Loudoun, we also draw the county&apos;s own parcel layer — the authoritative record. These
                are shaded property boundaries tagged <span className="font-medium">existing</span> or{" "}
                <span className="font-medium">proposed</span>, with the owner, planning status, acreage,
                building square footage, zoning, and associated land-use case numbers where the county
                publishes them. The address scorecard totals the existing and proposed square footage and
                acreage within your radius so you can see how much data-center land is already entitled
                nearby.
              </p>
              <p className="text-xs opacity-80 mt-2">
                Notes: parcel attributes reflect the county&apos;s GIS at the time of your query and can lag the
                latest board action.
              </p>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Where a data center can go (zoning)</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://logis.loudoun.gov/" label="Loudoun County — Official Zoning" />
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                The zoning overlay shades the Loudoun districts where a data center may be approved by special
                exception (SPEX) — the industrial and planned-development zones the county itself flags for
                data-center use. It answers a question the point layers can&apos;t: not just where data centers
                are, but where the next one is <span className="italic">allowed</span> to be proposed.
              </p>
              <p className="text-xs opacity-80 mt-2">
                Notes: zoning is a necessary condition, not a guarantee — an eligible parcel still requires its
                own application, review, and approval. Always confirm a specific site through county
                permitting.
              </p>
            </div>
          </div>
        </section>

        {/* Power grid */}
        <section className={section}>
          <div className={eyebrow}>Built to feed them</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-8">Power grid &amp; proposed infrastructure</h2>

          <div className="space-y-8 max-w-2xl">
            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Transmission lines &amp; substations</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://hifld-geoplatform.hub.arcgis.com/" label="HIFLD (Homeland Infrastructure Foundation-Level Data)" />
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                Existing high-voltage transmission lines and electric substations are queried on demand from{" "}
                <SourceLink href="https://hifld-geoplatform.hub.arcgis.com/" label="HIFLD" />, the federal open
                infrastructure dataset. These show the grid that already exists around a location — the spine
                a new data-center campus has to plug into.
              </p>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Proposed substations &amp; routes</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://www.pecva.org/" label="Piedmont Environmental Council (PEC)" />
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                Proposed substations and proposed transmission routes come from the{" "}
                <SourceLink href="https://www.pecva.org/" label="Piedmont Environmental Council" />, which maps
                the grid build-out tied to data-center demand in the region. These are the lines and stations
                that don&apos;t exist yet but are working through planning — often the ones neighbors find out
                about late.
              </p>
              <p className="text-xs opacity-80 mt-2">
                Notes: proposed infrastructure moves through review and can be re-routed, delayed, or
                withdrawn. Treat it as &quot;on the table,&quot; not final.
              </p>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Backup diesel generators</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://www.deq.virginia.gov/" label="Virginia DEQ air permits" /> (via PEC)
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                Data centers run large fleets of diesel generators for backup power, and each needs an air
                permit. We map the permitted sites from{" "}
                <SourceLink href="https://www.deq.virginia.gov/" label="Virginia DEQ" /> air-permit data
                (compiled by PEC), showing the number of permitted generators and their permitted NO₂
                (nitrogen-oxide) maximums. The scorecard tallies generators, sites, and total permitted NO₂
                within your radius.
              </p>
              <p className="text-xs opacity-80 mt-2">
                Notes: permitted maximums are ceilings, not measured emissions — real run-hours are typically
                far lower. They indicate permitted capacity, not what&apos;s actually emitted on a given day.
              </p>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="font-semibold mb-1">Power plants</h3>
              <div className="text-xs opacity-80 mb-2">
                <SourceLink href="https://www.openstreetmap.org/" label="OpenStreetMap" /> (via the Overpass API)
              </div>
              <p className="text-sm opacity-80 leading-relaxed">
                Power generation facilities are queried on demand from <SourceLink href="https://www.openstreetmap.org/" label="OpenStreetMap" /> for the area
                you&apos;re viewing, including fuel type and capacity where contributors have tagged them.
              </p>
              <p className="text-xs opacity-80 mt-2">
                Notes: OpenStreetMap is crowd-sourced, so coverage and detail vary by region.
              </p>
            </div>
          </div>
        </section>

        {/* EPA facilities */}
        <section className={section}>
          <div className={eyebrow}>On demand</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">EPA facilities</h2>
          <div className="space-y-3 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <div className="text-xs opacity-80">
              <SourceLink href="https://www.epa.gov/frs" label="EPA Facility Registry Service (FRS)" />
            </div>
            <p>
              Regulated and monitored facilities are queried on demand from the <SourceLink href="https://www.epa.gov/frs" label="EPA FRS" /> radial
              search API around the area you&apos;re viewing, rather than mirrored — the national registry is far
              too large to store. We show locations and basic attributes from the source data.
            </p>
            <p className="text-xs opacity-80">
              Notes: <SourceLink href="https://www.epa.gov/frs" label="EPA" /> records can lag real-world
              openings/closures and may be incomplete in some areas.
            </p>
          </div>
        </section>

        {/* Resident reports */}
        <section className={section}>
          <div className={eyebrow}>From the ground</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Resident reports</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              The datasets above describe the built environment. Residents describe what it&apos;s like to live
              next to it. Anyone can{" "}
              <Link href="/report" className="text-brand hover:text-brand-strong underline underline-offset-2">file a short report</Link>{" "}
              — noise, light, truck traffic, construction, water, or another impact — tied to a location and a
              severity. Reports are anonymous by design: we never publish or expose who submitted one.
            </p>
            <p>
              Every submission is held for review and only appears on the map after a moderator approves it.
              Submissions are rate-limited, and must be near a known data center to be accepted, which keeps
              the layer focused and resistant to spam. On the map, approved reports are colored by category
              and sized by severity.
            </p>
            <p className="text-xs opacity-80">
              Notes: resident reports are first-hand accounts, not verified measurements. They tell you what
              people are experiencing, not a regulated reading — weigh them as lived context alongside the
              official layers.
            </p>
          </div>
        </section>

        {/* Smoke */}
        <section className={section}>
          <div className={eyebrow}>
            <SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA HMS" />
          </div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Smoke</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              Smoke plume data comes from <SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA's" /> daily satellite analysis. It&apos;s published as
              GeoJSON polygons and commonly includes density categories (Light, Medium, Heavy),
              when available in the source dataset. Arounded refreshes it daily and displays it as an
              overlay on the map.
            </p>
            <div className="border-l-2 border-brand/40 pl-4">
              <p className="font-semibold mb-1">What &quot;smoke day&quot; means</p>
              <p className="opacity-80">
                A day when a <SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA" /> smoke plume polygon overlapped a saved location at
                least once. We calculate this with geometry-based detection (point-in-polygon), then
                log it daily for saved places.
              </p>
              <p className="text-xs opacity-80 mt-2">
                It&apos;s a consistent signal for pattern tracking — it does not measure indoor
                exposure or duration.
              </p>
            </div>
            <p className="text-xs opacity-80">
              Notes: satellite interpretation can miss low-level smoke or fast-changing events.
              Conditions can change quickly within a day.
            </p>
          </div>
        </section>

        {/* Air quality */}
        <section className={section}>
          <div className={eyebrow}>
            <SourceLink href="https://open-meteo.com/en/docs/air-quality-api" label="Open-Meteo Air Quality" />
          </div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Air quality</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              Arounded shows PM2.5 and US AQI values for a location. PM2.5 refers to fine
              particulate matter. US AQI is a standardized scale that converts pollutant levels
              into a single number that&apos;s easier to interpret (higher = worse air quality).
            </p>
            <p>
              For saved places, we log daily values once per day so you can see history and
              trends over the last 90 days — smoke-day counts, and average and peak AQI.
            </p>
            <p>
              The <SourceLink href="https://openaq.org/" label="OpenAQ" /> layer complements these
              modeled values by mapping the physical air-quality monitors nearby — government and
              research sensors — so you can see where real-world readings actually come from.
            </p>
            <p className="text-xs opacity-80">
              Notes: air-quality values can be based on a mix of station observations and models.
              Local micro-conditions may differ from the nearest estimate.
            </p>
          </div>
        </section>

        {/* Weather */}
        <section className={section}>
          <div className={eyebrow}>
            <SourceLink href="https://open-meteo.com/en/docs" label="Open-Meteo Weather" />
          </div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Weather</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              Weather includes temperature and daily highs/lows (and may include wind/humidity
              depending on the view). These values help explain context around air quality and
              smoke conditions.
            </p>
            <p className="text-xs opacity-80">
              Notes: forecasts are model-based and can vary by elevation, proximity to water,
              and urban heat effects.
            </p>
          </div>
        </section>

        {/* Civic decisions */}
        <section className={section}>
          <div className={eyebrow}>Who decides</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Civic decisions</h2>
          <p className="opacity-80 leading-relaxed max-w-2xl text-[15px]">
            Data centers, substations, and rezonings get decided at public hearings — often with little
            notice. Arounded surfaces upcoming and recent{" "}
            <Link href="/decisions" className="text-brand hover:text-brand-strong underline underline-offset-2">decisions</Link>{" "}
            so you can see what&apos;s on the agenda near you. These are community- and admin-sourced and
            curated, rather than scraped from a single feed, so coverage is best in the counties we focus on.
          </p>
        </section>

        {/* Change tracking */}
        <section className={section}>
          <div className={eyebrow}>Over time</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Change tracking</h2>
          <p className="opacity-80 leading-relaxed max-w-2xl text-[15px]">
            As datasets refresh, Arounded records when facilities appear or disappear so you can
            see how an area is changing, not just its current state. Those events are summarized
            in plain language on the{" "}
            <Link href="/changes" className="text-brand hover:text-brand-strong underline underline-offset-2">change log</Link>.
          </p>
        </section>

        {/* Update frequency — divided list */}
        <section className={section}>
          <div className={eyebrow}>Cadence</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-8">Update frequency</h2>
          <dl className="divide-y divide-line border-t border-line max-w-2xl">
            {FREQUENCY.map((f) => (
              <div key={f.t} className="grid sm:grid-cols-[220px_1fr] gap-1 sm:gap-6 py-4">
                <dt className="font-semibold text-sm">{f.t}</dt>
                <dd className="text-sm opacity-75 leading-relaxed">{f.d}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Using it well */}
        <section className={section}>
          <div className={eyebrow}>Guidance</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Using it well</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              Arounded is at its best for context and patterns — not split-second decisions. If
              you&apos;re deciding whether to evacuate, whether it&apos;s safe to be outside during
              an emergency, or managing serious symptoms, lean on official alerts and medical
              guidance first.
            </p>
            <p>
              For everyday life — and for showing up to a hearing informed — the combined view earns its
              keep: the data centers and grid proposed near a specific address, the backup-generator capacity
              that comes with them, what neighbors are reporting, and how heat, air quality, and smoke shift
              with the seasons.
            </p>
          </div>
        </section>

        {/* Limitations */}
        <section className={section}>
          <div className={eyebrow}>Honest caveats</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Limitations</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              Environmental conditions and development plans can change quickly. Any map-based view is an
              approximation of a complex world. Arounded prioritizes consistency and transparency over
              &quot;perfect precision.&quot;
            </p>
            <p>
              Smoke data is based on satellite interpretation and reflects where plumes were identified.
              &quot;Smoke day&quot; means plume overlap — it does not measure exposure duration, indoor air quality,
              or personal health impact.
            </p>
            <p>
              Proposed infrastructure can be re-routed or withdrawn; permitted generator totals are ceilings,
              not measured emissions; county parcel and zoning data reflect the GIS at query time; and
              resident reports are first-hand accounts, not verified readings. Facilities and infrastructure
              layers can contain omissions or out-of-date records depending on the source.
            </p>
            <p className="text-brand/90">
              If something looks wrong, treat it as a signal to verify — not a final answer.
            </p>
          </div>
        </section>

        {/* Not medical advice */}
        <section className={section}>
          <div className={eyebrow}>Important</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Not medical advice</h2>
          <div className="space-y-4 opacity-80 leading-relaxed max-w-2xl text-[15px]">
            <p>
              Arounded provides environmental information for educational purposes. It is not medical advice.
            </p>
            <p>
              If you have health concerns related to smoke or air quality, follow guidance from a healthcare
              professional and official public health agencies.
            </p>
          </div>
        </section>

        {/* Sources & attribution */}
        <section className={section}>
          <div className={eyebrow}>Credit where it&apos;s due</div>
          <h2 className="text-2xl sm:text-4xl font-black uppercase tracking-tight mb-5">Sources &amp; attribution</h2>
          <p className="opacity-80 leading-relaxed max-w-2xl text-[15px] mb-6">
            Arounded is built on public and openly-licensed data. We credit each source and respect its license.
          </p>
          <ul className="divide-y divide-line border-t border-line max-w-2xl text-sm">
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://geohub-loudoungis.opendata.arcgis.com/" label="Loudoun County GIS" /> — official
              data-center parcels, substations, and zoning layers.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://www.pecva.org/" label="Piedmont Environmental Council (PEC)" /> — proposed
              substations and transmission routes, and compiled diesel-generator air permits.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://hifld-geoplatform.hub.arcgis.com/" label="HIFLD" /> — existing
              transmission lines and electric substations.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://www.deq.virginia.gov/" label="Virginia DEQ" /> — air-permit data for
              backup generators.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://www.fractracker.org/data-centers/" label="FracTracker Alliance" /> — U.S. data-center tracker (proposed &amp; operating sites),
              used under its non-commercial terms with attribution.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://www.openstreetmap.org/copyright" label="OpenStreetMap" /> contributors — power plants and related features.
              Data is © OpenStreetMap contributors, available under the{" "}
              <SourceLink href="https://opendatacommons.org/licenses/odbl/" label="Open Database License (ODbL)" />.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://openaq.org/" label="OpenAQ" /> — air-quality monitoring station locations.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://www.ospo.noaa.gov/Products/land/hms.html" label="NOAA HMS" />,{" "}
              <SourceLink href="https://www.epa.gov/frs" label="EPA FRS" />, and{" "}
              <SourceLink href="https://open-meteo.com/en/docs" label="Open-Meteo" /> — smoke, facilities, and weather/air data.
            </li>
            <li className="py-4 opacity-80 leading-relaxed">
              <SourceLink href="https://www.mapbox.com/" label="Mapbox" /> — base map tiles and geocoding.
            </li>
          </ul>
        </section>

        {/* Back to map */}
        <div className="pt-10 border-t border-line">
          <Link
            href="/map"
            className="inline-block px-6 py-3 bg-brand text-brand-ink rounded-lg font-medium hover:bg-brand-strong transition-colors"
          >
            Explore the map
          </Link>
        </div>
      </div>
      <Footer />
    </div>
  );
}
