import type { Metadata } from "next";
import { Suspense } from "react";
import MapView from "@/src/components/MapView";

export const metadata: Metadata = {
  title: "Interactive map",
  description:
    "Explore data centers, power lines and substations, generator permits, county zoning, air quality and wildfire smoke on one interactive map — then see what's near any address.",
  alternates: { canonical: "/map" },
};

function MapViewWrapper() {
  return <MapView />;
}

export default function MapPage() {
  return (
    <Suspense fallback={<div className="w-full h-screen bg-ground" />}>
      <MapViewWrapper />
    </Suspense>
  );
}
