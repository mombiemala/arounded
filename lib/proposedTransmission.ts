// Curated set of major proposed / in-development transmission projects driven by
// Northern Virginia data-center load. Hand-maintained from public reporting.
//
// IMPORTANT: coordinates are APPROXIMATE area markers, not surveyed routes. PJM
// and the utilities do not publish open route geometry, so each entry points to
// an authoritative source for the official proposed path. When PEC's digitized
// route layer becomes queryable, this can be upgraded to real line geometry.

export type ProposedProject = {
  id: string;
  name: string;
  voltageKv: number | null;
  developer: string;
  status: string;
  area: string;
  inService: string | null;
  blurb: string;
  sourceLabel: string;
  sourceUrl: string;
  // Approximate marker for the project's general area.
  lat: number;
  lng: number;
};

export const PROPOSED_TRANSMISSION: ProposedProject[] = [
  {
    id: "nova-500kv-loop",
    name: "Northern Virginia 500 kV Loop",
    voltageKv: 500,
    developer: "Dominion Energy",
    status: "In development (approved / permitting)",
    area: "Eastern Loudoun",
    inService: "Golden–Mars targeted June 1, 2028",
    blurb:
      "Three new 500 kV lines — Aspen–Golden (~9.4 mi), Golden–Mars, and Mars–Wishing Star — to complete a reliability loop serving the eastern Loudoun data-center corridor. PJM has approved all three; they are in permitting.",
    sourceLabel: "Piedmont Environmental Council",
    sourceUrl:
      "https://www.pecva.org/work/energy-work/push-back-against-more-transmission-lines-for-data-centers/",
    lat: 39.015,
    lng: -77.47,
  },
  {
    id: "nova-525kv-hvdc-backbone",
    name: "525 kV HVDC backbone into Loudoun",
    voltageKv: 525,
    developer: "Dominion Energy (PJM 2025 RTEP Window 1)",
    status: "Approved — PJM 2025 RTEP Window 1",
    area: "Loudoun County",
    inService: null,
    blurb:
      "An underground high-voltage DC 'backbone' line approved in PJM's 2025 RTEP Window 1, designed to deliver roughly 3,000 MW of additional capacity into Loudoun County.",
    sourceLabel: "Utility Dive — PJM RTEP approval",
    sourceUrl:
      "https://www.utilitydive.com/news/pjm-rtep-transmission-expansion-plan-dominion-nextera-exelon/812311/",
    lat: 39.10,
    lng: -77.56,
  },
  {
    id: "pw-digital-gateway",
    name: "Prince William Digital Gateway transmission",
    voltageKv: null,
    developer: "Dominion Energy",
    status: "Proposed — right-of-way not yet allocated",
    area: "Western Prince William",
    inService: null,
    blurb:
      "New substations and connecting transmission to serve the Prince William Digital Gateway data-center corridor near Gainesville and the Manassas Battlefield. PEC notes no right-of-way has yet been allocated for the connecting lines.",
    sourceLabel: "Piedmont Environmental Council",
    sourceUrl:
      "https://www.pecva.org/resources/publications/piedmont-view/power-surge-data-center-boom-leads-to-expansive-transmission-proposals/",
    lat: 38.83,
    lng: -77.60,
  },
  {
    id: "valley-link-765kv",
    name: "Valley Link (Joshua Falls–Yeat) 765 kV",
    voltageKv: 765,
    developer: "Valley Link Transmission",
    status: "Selected — PJM 2025 RTEP Window 1",
    area: "Regional (west of NoVa, ~9 counties)",
    inService: null,
    blurb:
      "A 115-mile, 765 kV line selected in PJM's 2025 RTEP Window 1 to carry power toward Northern Virginia's data-center load, routed through as many as nine Virginia counties west and south of the region. Marker is an approximate western waypoint, not the route.",
    sourceLabel: "Piedmont Environmental Council",
    sourceUrl: "https://www.pecva.org/region/clarke/valley-link-expands-to-coal-country/",
    lat: 39.00,
    lng: -77.88,
  },
];
