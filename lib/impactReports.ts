// Resident impact reports — shared types and category metadata.

export type ImpactCategory =
  | "noise"
  | "air"
  | "water"
  | "light"
  | "dust"
  | "traffic"
  | "health"
  | "other";

export type ImpactReport = {
  id: string;
  created_at: string;
  lat: number;
  lng: number;
  category: ImpactCategory;
  severity: number; // 1..3
  description: string | null;
  address_label: string | null;
};

export const IMPACT_CATEGORIES: { value: ImpactCategory; label: string; color: string }[] = [
  { value: "noise", label: "Noise / hum", color: "#5c7cfa" },
  { value: "air", label: "Air / fumes", color: "#e8590c" },
  { value: "water", label: "Water", color: "#15aabf" },
  { value: "light", label: "Light / glare", color: "#fab005" },
  { value: "dust", label: "Dust / construction", color: "#a1836a" },
  { value: "traffic", label: "Traffic", color: "#7048e8" },
  { value: "health", label: "Health", color: "#e64980" },
  { value: "other", label: "Other", color: "#868e96" },
];

export const SEVERITY_LABEL: Record<number, string> = {
  1: "Minor",
  2: "Moderate",
  3: "Severe",
};

const CAT_MAP = Object.fromEntries(IMPACT_CATEGORIES.map((c) => [c.value, c]));

export function categoryLabel(c: string): string {
  return CAT_MAP[c]?.label ?? "Other";
}
export function categoryColor(c: string): string {
  return CAT_MAP[c]?.color ?? "#868e96";
}
export function isImpactCategory(c: unknown): c is ImpactCategory {
  return typeof c === "string" && c in CAT_MAP;
}
