import type { Metadata } from "next";
import { Big_Shoulders, Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// "Neighborhood Press" identity — a community poster / civic riso zine.
//   display — Big Shoulders (built for civic data; bold, condensed)
//   body/UI — Archivo (a workhorse grotesque with civic character)
//   data    — JetBrains Mono (the stamped, mechanical voice)
const display = Big_Shoulders({
  variable: "--ff-display",
  subsets: ["latin"],
  display: "swap",
});

const body = Archivo({
  variable: "--ff-body",
  subsets: ["latin"],
  display: "swap",
});

const mono = JetBrains_Mono({
  variable: "--ff-mono",
  subsets: ["latin"],
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://arounded.heykamala.com";
const DESCRIPTION =
  "A free, transparent map of what surrounds the places you care about — data centers, facilities, power, air quality and wildfire smoke — and the local decisions that change them.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Arounded — See what's moving in around you",
    template: "%s · Arounded",
  },
  description: DESCRIPTION,
  openGraph: {
    title: "Arounded — See what's moving in around you",
    description: DESCRIPTION,
    siteName: "Arounded",
    url: SITE_URL,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Arounded — See what's moving in around you",
    description: DESCRIPTION,
  },
};

// Site-wide structured data: identifies the site and its publisher, and wires
// the search box to the address-lookup tool. Emitted on every page.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "Arounded",
      description: DESCRIPTION,
      publisher: { "@id": `${SITE_URL}/#org` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/near?a={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#org`,
      name: "Arounded",
      url: SITE_URL,
      description:
        "A free, transparent map of what surrounds an address — data centers, the power grid, air, and the local decisions that change them.",
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${display.variable} ${body.variable} ${mono.variable}`}
    >
      <body className="antialiased">
        {/* Apply a saved theme choice before paint; otherwise follow the device. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('arounded-theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);}catch(e){}",
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
        {children}
      </body>
    </html>
  );
}
