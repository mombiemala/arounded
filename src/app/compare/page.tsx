import type { Metadata } from "next";
import CompareClient from "./CompareClient";

export const metadata: Metadata = {
  title: "Compare two addresses",
  description:
    "Put two addresses side by side on Arounded — nearby data centers, air quality, and wildfire smoke — to see how what's around them differs.",
  alternates: { canonical: "/compare" },
};

export default function ComparePage() {
  return <CompareClient />;
}
