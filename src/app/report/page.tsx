import type { Metadata } from "next";
import Navigation from "@/src/components/Navigation";
import Footer from "@/src/components/Footer";
import ReportForm from "@/src/components/ReportForm";

export const metadata: Metadata = {
  title: "Report an impact · Arounded",
  description:
    "Tell your neighbors what it's like to live near a data center — noise, air, water, light, dust, traffic, or health. Anonymous and moderated.",
};

export default function ReportPage() {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <Navigation />
      <section className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-flame-ink font-bold mb-3">
          Resident reports
        </div>
        <h1 className="text-4xl sm:text-5xl font-black uppercase tracking-tight leading-[0.9] mb-3">
          What&apos;s it like to live next to it?
        </h1>
        <p className="opacity-75 leading-relaxed mb-8 max-w-xl">
          The permits and the maps tell part of the story. You live the rest. Report the noise, the fumes, the
          glare, the trucks — so your neighbors, officials, and the next buyer can see what the data doesn&apos;t
          show. Anonymous, moderated, and placed on the map once reviewed.
        </p>

        <ReportForm />

        <p className="text-xs opacity-50 leading-relaxed mt-6">
          Reports are one resident&apos;s experience, not verified measurements. We review each one to keep out
          spam, but we don&apos;t confirm the underlying claim. For emergencies or code violations, contact your
          county directly.
        </p>
      </section>
      <Footer />
    </div>
  );
}
