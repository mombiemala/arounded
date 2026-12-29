"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import mapboxgl from "mapbox-gl";
import * as turf from "@turf/turf";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

type GeocodeFeature = {
  id: string;
  place_name: string;
  center: [number, number]; // [lng, lat]
};

const DEFAULT_CENTER: [number, number] = [-77.5636, 39.1157]; // Leesburg-ish
const DEFAULT_ZOOM = 9;

const RADIUS_OPTIONS_MILES = [1, 3, 10, 25] as const;

// Format a "YYYY-MM-DD" date (the data_centers refresh stamp) as e.g. "Dec 14, 2026",
// parsing the parts directly so there's no timezone drift. Shown in the legend.
const UPDATED_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function formatUpdated(isoDate: string): string | null {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return null;
  return `${UPDATED_MONTHS[m - 1]} ${d}, ${y}`;
}

function milesToKm(miles: number) {
  return miles * 1.609344;
}

// US EPA AQI categories — used to make the raw AQI number readable at a glance.
function aqiCategory(aqi: number): { label: string; color: string } {
  if (aqi <= 50) return { label: "Good", color: "#51cf66" };
  if (aqi <= 100) return { label: "Moderate", color: "#ffd43b" };
  if (aqi <= 150) return { label: "Unhealthy (sensitive)", color: "#ffa94d" };
  if (aqi <= 200) return { label: "Unhealthy", color: "#ff6b6b" };
  if (aqi <= 300) return { label: "Very unhealthy", color: "#cc5de8" };
  return { label: "Hazardous", color: "#e64980" };
}

// Escape values before interpolating into popup HTML (defense against markup
// sneaking in through dataset fields).
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pointCoords(
  feature: mapboxgl.GeoJSONFeature
): [number, number] | null {
  const geometry = feature.geometry;
  return geometry.type === "Point"
    ? (geometry.coordinates as [number, number])
    : null;
}

function dcStatus(status: unknown): { label: string; color: string } {
  switch (status) {
    case "proposed": return { label: "Proposed", color: "#ecab3f" };
    case "construction": return { label: "Under construction", color: "#cf7d4a" };
    case "expanding": return { label: "Expanding", color: "#cf7d4a" };
    case "cancelled": return { label: "Cancelled", color: "#7c766c" };
    case "operational": return { label: "Operating", color: "#b7a582" };
    default: return { label: "Unknown", color: "#b7a582" };
  }
}

function pointsToFeatureCollection(
  items: PointItem[]
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: items.map((d) => ({
      type: "Feature",
      properties: {
        id: d.id,
        name: d.name,
        status: d.status ?? "unknown",
        source: d.source ?? "",
        fuel: d.fuel ?? null,
        capacity: d.capacity ?? null,
        notes: d.notes ?? null,
        maxVolt: d.maxVolt ?? null,
        lines: d.lines ?? null,
        generators: d.generators ?? null,
        capacityKw: d.capacityKw ?? null,
        no2: d.no2 ?? null,
        permitUrl: d.permitUrl ?? null,
        year: d.year ?? null,
        county: d.county ?? null,
      },
      geometry: { type: "Point", coordinates: [d.lng, d.lat] },
    })),
  };
}

type MapboxV6Feature = {
  id?: string;
  properties?: {
    mapbox_id?: string;
    name?: string;
    full_address?: string;
    place_formatted?: string;
  };
  geometry?: { coordinates?: [number, number] };
};

async function geocode(query: string): Promise<GeocodeFeature[]> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) throw new Error("Missing NEXT_PUBLIC_MAPBOX_TOKEN");

  const url =
    "https://api.mapbox.com/search/geocode/v6/forward" +
    `?q=${encodeURIComponent(query)}` +
    `&access_token=${token}&autocomplete=true&limit=5&country=us`;

  const res = await fetch(url);
  if (!res.ok) throw new Error("Geocoding request failed");

  const data: { features?: MapboxV6Feature[] } = await res.json();
  return (data.features ?? [])
    .filter((f) => Array.isArray(f.geometry?.coordinates))
    .map((f, i) => {
      const props = f.properties ?? {};
      const name =
        props.full_address ?? props.name ?? props.place_formatted ?? "Unknown place";
      return {
        id: props.mapbox_id ?? f.id ?? `${name}-${i}`,
        place_name: name,
        center: f.geometry!.coordinates as [number, number],
      };
    });
}
import { supabase } from "@/lib/supabaseClient";
import { createBrowserClient } from "@/lib/supabaseBrowser";
import { useAuth } from "@/lib/useAuth";
import Link from "next/link";
import RecentChanges from "@/src/components/RecentChanges";
import Sparkline from "@/src/components/Sparkline";
import NearbyDecisions from "@/src/components/NearbyDecisions";
import { IMPACT_CATEGORIES, categoryColor, categoryLabel, SEVERITY_LABEL, type ImpactReport } from "@/lib/impactReports";

// Mapbox "match" expression: category -> color.
const REPORT_COLOR_MATCH: (string | string[])[] = [
  "match",
  ["get", "category"],
  ...IMPACT_CATEGORIES.flatMap((c) => [c.value, c.color]),
  "#868e96",
];

type PointItem = {
  id: string;
  name: string;
  status?: string | null;
  lat: number;
  lng: number;
  source?: string | null;
  fuel?: string | null;
  capacity?: string | null;
  notes?: string | null;
  maxVolt?: number | null;
  lines?: number | null;
  // Air-permit fields
  generators?: number | null;
  capacityKw?: number | null;
  no2?: number | null;
  permitUrl?: string | null;
  county?: string | null;
  year?: number | null;
};

type DailyConditionRow = {
  date: string;
  smoke_present: boolean | null;
  us_aqi: number | null;
  temp_max_f: number | null;
};

type SavedPlace = {
  id: string;
  label: string;
  name: string | null;
  lat: number;
  lng: number;
};

type HistoryStats = {
  smoke7: number;
  smoke30: number;
  smoke90: number;
  avgAqi: number | null;
  peakAqi: number | null;
  smokeTrend: "worse" | "better" | "flat" | null;
  summary: string | null;
};

const PLACE_LABEL_PRESETS = ["Home", "Work", "School", "Other"] as const;

export default function MapView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const skipSearchRef = useRef(false);
  const geoTriedRef = useRef(false);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeFeature[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedPlace, setSelectedPlace] = useState<GeocodeFeature | null>(
    null
  );
  const [radiusMiles, setRadiusMiles] = useState<(typeof RADIUS_OPTIONS_MILES)[number]>(
    10
  );

  const [showDataCenters, setShowDataCenters] = useState(true);
  const [showCountyDc, setShowCountyDc] = useState(false);
  const [showHeat, setShowHeat] = useState(false);
  const [showEpaFacilities, setShowEpaFacilities] = useState(false);
  const [showPowerPlants, setShowPowerPlants] = useState(false);
  const [showPowerLines, setShowPowerLines] = useState(false);
  const [showSubstations, setShowSubstations] = useState(false);
  const [showProposedSubs, setShowProposedSubs] = useState(false);
  const [showAirPermits, setShowAirPermits] = useState(false);
  const [showProposed, setShowProposed] = useState(false);
  const [showCountySubs, setShowCountySubs] = useState(false);
  const [showDcZoning, setShowDcZoning] = useState(false);
  const [showPwcDc, setShowPwcDc] = useState(false);
  const [showPwcZoning, setShowPwcZoning] = useState(false);
  const [showFairfaxZoning, setShowFairfaxZoning] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const [showAirStations, setShowAirStations] = useState(false);
  const [showSmoke, setShowSmoke] = useState(true);

  const [dataCenters, setDataCenters] = useState<PointItem[]>([]);
  // Most recent data_centers refresh date (set daily by the cron job), shown in the legend.
  const [layersUpdated, setLayersUpdated] = useState<string | null>(null);
  const [epaFacilities, setEpaFacilities] = useState<PointItem[]>([]);
  const [powerPlants, setPowerPlants] = useState<PointItem[]>([]);
  const [powerLines, setPowerLines] = useState<GeoJSON.FeatureCollection | null>(null);
  const [substations, setSubstations] = useState<PointItem[]>([]);
  const [proposedSubs, setProposedSubs] = useState<PointItem[]>([]);
  const [airPermits, setAirPermits] = useState<PointItem[]>([]);
  const [proposed, setProposed] = useState<GeoJSON.FeatureCollection | null>(null);
  const [countyDc, setCountyDc] = useState<GeoJSON.FeatureCollection | null>(null);
  const [countySubs, setCountySubs] = useState<GeoJSON.FeatureCollection | null>(null);
  const [dcZoning, setDcZoning] = useState<GeoJSON.FeatureCollection | null>(null);
  const [pwcDc, setPwcDc] = useState<GeoJSON.FeatureCollection | null>(null);
  const [pwcZoning, setPwcZoning] = useState<GeoJSON.FeatureCollection | null>(null);
  const [fairfaxZoning, setFairfaxZoning] = useState<GeoJSON.FeatureCollection | null>(null);
  const [reports, setReports] = useState<ImpactReport[]>([]);
  const [airStations, setAirStations] = useState<PointItem[]>([]);
  const [layerError, setLayerError] = useState<string | null>(null);

  const [smokeData, setSmokeData] = useState<GeoJSON.FeatureCollection | null>(null);
  const [smokeLoading, setSmokeLoading] = useState(false);

  const [weather, setWeather] = useState<{
    tempF: number | null;
    humidity: number | null;
    windMph: number | null;
    todayHighF: number | null;
    todayLowF: number | null;
  } | null>(null);

  const [air, setAir] = useState<{
    pm25: number | null;
    pm10: number | null;
    usAqi: number | null;
    aod: number | null;
    dust: number | null;
  } | null>(null);

  const [conditionsError, setConditionsError] = useState<string | null>(null);
  const [conditionsLoading, setConditionsLoading] = useState(false);

  const [history, setHistory] = useState<DailyConditionRow[] | null>(null);
  const [historyStats, setHistoryStats] = useState<HistoryStats | null>(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [saveLabel, setSaveLabel] = useState("Home");
  const [copiedToast, setCopiedToast] = useState(false);
  const [initializedFromUrl, setInitializedFromUrl] = useState(false);

  const { user } = useAuth();
  const supabaseClient = createBrowserClient();

  // Read URL params on mount
  useEffect(() => {
    if (initializedFromUrl) return;

    const lat = searchParams.get("lat");
    const lng = searchParams.get("lng");
    const z = searchParams.get("z");
    const layers = searchParams.get("layers");

    if (lat && lng) {
      const parsedLat = parseFloat(lat);
      const parsedLng = parseFloat(lng);
      if (!isNaN(parsedLat) && !isNaN(parsedLng)) {
        setSelectedPlace({
          id: "url",
          place_name: `${parsedLat.toFixed(4)}, ${parsedLng.toFixed(4)}`,
          center: [parsedLng, parsedLat],
        });
      }
    }

    if (z) {
      const parsedZ = parseFloat(z);
      if (!isNaN(parsedZ) && mapRef.current) {
        mapRef.current.setZoom(parsedZ);
      }
    }

    if (layers) {
      const layerList = layers.split(",");
      setShowDataCenters(layerList.includes("datacenters"));
      setShowCountyDc(layerList.includes("countydc"));
      setShowHeat(layerList.includes("heat"));
      setShowEpaFacilities(layerList.includes("epa"));
      setShowPowerPlants(layerList.includes("power"));
      setShowPowerLines(layerList.includes("lines"));
      setShowSubstations(layerList.includes("substations"));
      setShowProposedSubs(layerList.includes("propsubs"));
      setShowAirPermits(layerList.includes("airpermits"));
      setShowProposed(layerList.includes("proposed"));
      setShowCountySubs(layerList.includes("countysubs"));
      setShowDcZoning(layerList.includes("dczoning"));
      setShowPwcDc(layerList.includes("pwcdc"));
      setShowPwcZoning(layerList.includes("pwczoning"));
      setShowFairfaxZoning(layerList.includes("ffxzoning"));
      setShowReports(layerList.includes("reports"));
      setShowAirStations(layerList.includes("air"));
      setShowSmoke(layerList.includes("smoke"));
    }

    setInitializedFromUrl(true);
  }, [searchParams, initializedFromUrl]);

  // On first load, center on the visitor's location — unless the URL already
  // specifies a place or one is selected. Falls back silently to the default.
  useEffect(() => {
    if (!initializedFromUrl || geoTriedRef.current) return;
    geoTriedRef.current = true;

    const hasUrlLocation = searchParams.get("lat") && searchParams.get("lng");
    if (hasUrlLocation || selectedPlace) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSelectedPlace({
          id: "geo",
          place_name: "Your location",
          center: [pos.coords.longitude, pos.coords.latitude],
        });
      },
      () => {
        // Permission denied or unavailable — keep the default view.
      },
      { timeout: 8000 }
    );
  }, [initializedFromUrl, searchParams, selectedPlace]);

  const center = useMemo<[number, number]>(() => {
    return selectedPlace?.center ?? DEFAULT_CENTER;
  }, [selectedPlace]);

  // Sync URL params when layer toggles change
  useEffect(() => {
    if (!initializedFromUrl || !mapRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const activeLayers: string[] = [];
    if (showDataCenters) activeLayers.push("datacenters");
    if (showCountyDc) activeLayers.push("countydc");
    if (showHeat) activeLayers.push("heat");
    if (showEpaFacilities) activeLayers.push("epa");
    if (showPowerPlants) activeLayers.push("power");
    if (showPowerLines) activeLayers.push("lines");
    if (showSubstations) activeLayers.push("substations");
    if (showProposedSubs) activeLayers.push("propsubs");
    if (showAirPermits) activeLayers.push("airpermits");
    if (showProposed) activeLayers.push("proposed");
    if (showCountySubs) activeLayers.push("countysubs");
    if (showDcZoning) activeLayers.push("dczoning");
    if (showPwcDc) activeLayers.push("pwcdc");
    if (showPwcZoning) activeLayers.push("pwczoning");
    if (showFairfaxZoning) activeLayers.push("ffxzoning");
    if (showReports) activeLayers.push("reports");
    if (showAirStations) activeLayers.push("air");
    if (showSmoke) activeLayers.push("smoke");

    if (activeLayers.length > 0) {
      params.set("layers", activeLayers.join(","));
    } else {
      params.delete("layers");
    }

    const newUrl = `${window.location.pathname}?${params.toString()}`;
    router.replace(newUrl, { scroll: false });
  }, [showDataCenters, showCountyDc, showHeat, showEpaFacilities, showPowerPlants, showPowerLines, showSubstations, showProposedSubs, showAirPermits, showProposed, showCountySubs, showDcZoning, showPwcDc, showPwcZoning, showFairfaxZoning, showReports, showAirStations, showSmoke, initializedFromUrl, router]);

  // Sync zoom and center to URL when map moves (user interaction)
  useEffect(() => {
    if (!mapRef.current || !initializedFromUrl) return;

    const map = mapRef.current;
    let timeoutId: NodeJS.Timeout;

    const updateUrl = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        const params = new URLSearchParams();
        const center = map.getCenter();
        const zoom = map.getZoom();

        params.set("lat", center.lat.toFixed(4));
        params.set("lng", center.lng.toFixed(4));
        params.set("z", zoom.toFixed(2));

        const activeLayers: string[] = [];
        if (showDataCenters) activeLayers.push("datacenters");
        if (showCountyDc) activeLayers.push("countydc");
        if (showHeat) activeLayers.push("heat");
        if (showEpaFacilities) activeLayers.push("epa");
        if (showPowerPlants) activeLayers.push("power");
        if (showPowerLines) activeLayers.push("lines");
        if (showSubstations) activeLayers.push("substations");
        if (showProposedSubs) activeLayers.push("propsubs");
        if (showAirPermits) activeLayers.push("airpermits");
        if (showProposed) activeLayers.push("proposed");
        if (showCountySubs) activeLayers.push("countysubs");
        if (showDcZoning) activeLayers.push("dczoning");
        if (showPwcDc) activeLayers.push("pwcdc");
        if (showPwcZoning) activeLayers.push("pwczoning");
        if (showFairfaxZoning) activeLayers.push("ffxzoning");
        if (showReports) activeLayers.push("reports");
        if (showAirStations) activeLayers.push("air");
        if (showSmoke) activeLayers.push("smoke");

        if (activeLayers.length > 0) {
          params.set("layers", activeLayers.join(","));
        }

        const newUrl = `${window.location.pathname}?${params.toString()}`;
        router.replace(newUrl, { scroll: false });
      }, 300);
    };

    map.on("moveend", updateUrl);
    map.on("zoomend", updateUrl);

    return () => {
      clearTimeout(timeoutId);
      map.off("moveend", updateUrl);
      map.off("zoomend", updateUrl);
    };
  }, [initializedFromUrl, router, showDataCenters, showCountyDc, showHeat, showEpaFacilities, showPowerPlants, showPowerLines, showSubstations, showProposedSubs, showAirPermits, showProposed, showCountySubs, showDcZoning, showPwcDc, showPwcZoning, showFairfaxZoning, showReports, showAirStations, showSmoke]);

  // Initialize map once
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapRef.current) return;

    if (!process.env.NEXT_PUBLIC_MAPBOX_TOKEN) {
      console.error("Missing NEXT_PUBLIC_MAPBOX_TOKEN");
      return;
    }

    const initialCenter = searchParams.get("lat") && searchParams.get("lng")
      ? [parseFloat(searchParams.get("lng")!), parseFloat(searchParams.get("lat")!)] as [number, number]
      : DEFAULT_CENTER;
    const initialZoom = searchParams.get("z")
      ? parseFloat(searchParams.get("z")!)
      : DEFAULT_ZOOM;

    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: "mapbox://styles/mapbox/dark-v11",
      center: initialCenter,
      zoom: initialZoom,
    });

    mapRef.current = map;

    map.addControl(new mapboxgl.NavigationControl(), "bottom-right");

    map.on("load", () => {
      // Radius source + layer
      map.addSource("radius", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "radius-fill",
        type: "fill",
        source: "radius",
        paint: {
          "fill-opacity": 0.12,
        },
      });

      map.addLayer({
        id: "radius-outline",
        type: "line",
        source: "radius",
        paint: {
          "line-width": 2,
          "line-opacity": 0.6,
        },
      });

      // Center marker source + layer
      map.addSource("center-point", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [],
        },
      });

      map.addLayer({
        id: "center-point-circle",
        type: "circle",
        source: "center-point",
        paint: {
          "circle-radius": 6,
          "circle-stroke-width": 2,
          "circle-opacity": 0.95,
        },
      });

      // Data-center zoning overlay — districts where data centers are allowed by
      // Special Exception. A broad area tint, added first so it sits at the very
      // bottom, beneath every parcel and point layer.
      map.addSource("dc-zoning", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "dc-zoning-fill",
        type: "fill",
        source: "dc-zoning",
        paint: { "fill-color": "#0b7285", "fill-opacity": 0.14 },
      });
      map.addLayer({
        id: "dc-zoning-line",
        type: "line",
        source: "dc-zoning",
        paint: { "line-color": "#0b7285", "line-width": 1, "line-opacity": 0.5, "line-dasharray": [2, 1.5] },
      });
      map.setLayoutProperty("dc-zoning-fill", "visibility", "none");
      map.setLayoutProperty("dc-zoning-line", "visibility", "none");

      // Loudoun County official data-center parcels (polygons). Added first so
      // the fill sits beneath every point/heat layer. Colored by Category.
      map.addSource("county-dc", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "county-dc-fill",
        type: "fill",
        source: "county-dc",
        paint: {
          "fill-color": ["match", ["get", "category"], "Proposed", "#e64980", "#e0a43f"],
          "fill-opacity": 0.3,
        },
      });
      map.addLayer({
        id: "county-dc-line",
        type: "line",
        source: "county-dc",
        paint: {
          "line-color": ["match", ["get", "category"], "Proposed", "#e64980", "#e0a43f"],
          "line-width": 1.2,
          "line-opacity": 0.9,
        },
      });
      map.setLayoutProperty("county-dc-fill", "visibility", "none");
      map.setLayoutProperty("county-dc-line", "visibility", "none");

      // Loudoun County official substation parcels. Violet = existing, teal =
      // proposed. Beneath the point layers.
      map.addSource("county-subs", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "county-subs-fill",
        type: "fill",
        source: "county-subs",
        paint: {
          "fill-color": ["match", ["get", "category"], "Proposed", "#0c8599", "#7048e8"],
          "fill-opacity": 0.4,
        },
      });
      map.addLayer({
        id: "county-subs-line",
        type: "line",
        source: "county-subs",
        paint: {
          "line-color": ["match", ["get", "category"], "Proposed", "#0c8599", "#7048e8"],
          "line-width": 1.3,
          "line-opacity": 0.95,
        },
      });
      map.setLayoutProperty("county-subs-fill", "visibility", "none");
      map.setLayoutProperty("county-subs-line", "visibility", "none");

      // Prince William County Data Center Opportunity Zone Overlay — the county's
      // designated area where data centers are encouraged. Indigo tint, beneath points.
      map.addSource("pwc-zoning", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "pwc-zoning-fill",
        type: "fill",
        source: "pwc-zoning",
        paint: { "fill-color": "#5f3dc4", "fill-opacity": 0.14 },
      });
      map.addLayer({
        id: "pwc-zoning-line",
        type: "line",
        source: "pwc-zoning",
        paint: { "line-color": "#5f3dc4", "line-width": 1, "line-opacity": 0.5, "line-dasharray": [2, 1.5] },
      });
      map.setLayoutProperty("pwc-zoning-fill", "visibility", "none");
      map.setLayoutProperty("pwc-zoning-line", "visibility", "none");

      // Fairfax County I-5/I-6 districts — where data centers are allowed by right.
      // Rose tint, beneath points.
      map.addSource("fairfax-zoning", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "fairfax-zoning-fill",
        type: "fill",
        source: "fairfax-zoning",
        paint: { "fill-color": "#c2255c", "fill-opacity": 0.3 },
      });
      map.addLayer({
        id: "fairfax-zoning-line",
        type: "line",
        source: "fairfax-zoning",
        paint: { "line-color": "#f06595", "line-width": 1.5, "line-opacity": 1 },
      });
      map.setLayoutProperty("fairfax-zoning-fill", "visibility", "none");
      map.setLayoutProperty("fairfax-zoning-line", "visibility", "none");

      // Prince William County official data-center parcels (polygons). Gold = in
      // data-center use, pink = vacant land designated for it. Beneath points.
      map.addSource("pwc-dc", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "pwc-dc-fill",
        type: "fill",
        source: "pwc-dc",
        paint: {
          "fill-color": ["match", ["get", "category"], "vacant", "#e64980", "#e0a43f"],
          "fill-opacity": 0.32,
        },
      });
      map.addLayer({
        id: "pwc-dc-line",
        type: "line",
        source: "pwc-dc",
        paint: {
          "line-color": ["match", ["get", "category"], "vacant", "#e64980", "#e0a43f"],
          "line-width": 1.2,
          "line-opacity": 0.9,
        },
      });
      map.setLayoutProperty("pwc-dc-fill", "visibility", "none");
      map.setLayoutProperty("pwc-dc-line", "visibility", "none");

      // Data centers source + layer
      map.addSource("data-centers", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      // Data-center density heatmap (added first so it sits beneath the dots).
      // Fades out as you zoom in, handing off to the individual markers.
      map.addLayer({
        id: "data-centers-heat",
        type: "heatmap",
        source: "data-centers",
        maxzoom: 15,
        paint: {
          "heatmap-weight": 1,
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 7, 1, 13, 3],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0, "rgba(0,0,0,0)",
            0.2, "#2c7fb8",
            0.4, "#41b6c4",
            0.6, "#fecc5c",
            0.8, "#fd8d3c",
            1, "#e8590c",
          ],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 7, 12, 11, 24, 14, 42],
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.85, 15, 0.25],
        },
      });
      map.setLayoutProperty("data-centers-heat", "visibility", "none");

      map.addLayer({
        id: "data-centers-layer",
        type: "circle",
        source: "data-centers",
        paint: {
          "circle-radius": 6,
          // Color by project status — the whole point of the layer.
          "circle-color": [
            "match",
            ["get", "status"],
            "proposed", "#ecab3f",
            "construction", "#cf7d4a",
            "expanding", "#cf7d4a",
            "cancelled", "#7c766c",
            "operational", "#b7a582",
            "#b7a582",
          ],
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
          "circle-opacity": 0.9,
        },
      });

      // EPA facilities source + layer
      map.addSource("epa-facilities", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "epa-facilities-layer",
        type: "circle",
        source: "epa-facilities",
        paint: {
          "circle-radius": 5,
          "circle-color": "#4dabf7",
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
          "circle-opacity": 0.85,
        },
      });

      // Start with EPA hidden (toggle controls visibility)
      map.setLayoutProperty("epa-facilities-layer", "visibility", "none");

      // Power plants source + layer
      map.addSource("power-plants", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "power-plants-layer",
        type: "circle",
        source: "power-plants",
        paint: {
          "circle-radius": 6,
          "circle-color": "#51cf66",
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
          "circle-opacity": 0.85,
        },
      });
      map.setLayoutProperty("power-plants-layer", "visibility", "none");

      // Air-quality stations source + layer
      map.addSource("air-stations", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "air-stations-layer",
        type: "circle",
        source: "air-stations",
        paint: {
          "circle-radius": 5,
          "circle-color": "#22b8cf",
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
          "circle-opacity": 0.85,
        },
      });
      map.setLayoutProperty("air-stations-layer", "visibility", "none");

      // Transmission lines source + layer. Drawn beneath the point layers so
      // facility/substation dots stay legible on top of the lines.
      map.addSource("power-lines", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer(
        {
          id: "power-lines-layer",
          type: "line",
          source: "power-lines",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": [
              "case",
              ["==", ["get", "voltage"], null],
              "#8d84a8",
              [
                "interpolate",
                ["linear"],
                ["get", "voltage"],
                69, "#6a8cc7",
                230, "#e0944a",
                500, "#c0392b",
              ],
            ],
            "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.8, 11, 1.8, 15, 3.5],
            "line-opacity": 0.85,
          },
        },
        "data-centers-layer"
      );
      map.setLayoutProperty("power-lines-layer", "visibility", "none");

      // Substations source + layer (points, colored by max voltage).
      map.addSource("substations", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "substations-layer",
        type: "circle",
        source: "substations",
        paint: {
          "circle-radius": 5,
          "circle-color": [
            "case",
            ["==", ["get", "maxVolt"], null],
            "#b197d6",
            [
              "interpolate",
              ["linear"],
              ["get", "maxVolt"],
              69, "#6a8cc7",
              230, "#e0944a",
              500, "#c0392b",
            ],
          ],
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
          "circle-opacity": 0.9,
        },
      });
      map.setLayoutProperty("substations-layer", "visibility", "none");

      // Proposed transmission projects — real route geometry digitized by PEC
      // from PJM/Dominion filings. Drawn as a distinct dashed magenta line so it
      // reads as "planned", not built. Data fetched per view.
      map.addSource("proposed-transmission", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "proposed-transmission-layer",
        type: "line",
        source: "proposed-transmission",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#e64980",
          "line-width": ["interpolate", ["linear"], ["zoom"], 7, 1.6, 11, 3, 15, 5],
          "line-dasharray": [2, 1.5],
          "line-opacity": 0.95,
        },
      });
      map.setLayoutProperty("proposed-transmission-layer", "visibility", "none");

      // Proposed / newly-constructed substations (PEC). Diamond-like distinct
      // marker: hollow ring so they read apart from existing substations.
      map.addSource("proposed-subs", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "proposed-subs-layer",
        type: "circle",
        source: "proposed-subs",
        paint: {
          "circle-radius": 6,
          "circle-color": [
            "match",
            ["get", "status"],
            "Proposed", "#f06595",
            "#9775fa",
          ],
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 2,
          "circle-opacity": 0.85,
        },
      });
      map.setLayoutProperty("proposed-subs-layer", "visibility", "none");

      // Diesel-generator air permits (VA DEQ via PEC). Sized by generator count.
      map.addSource("air-permits", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "air-permits-layer",
        type: "circle",
        source: "air-permits",
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["coalesce", ["get", "generators"], 0],
            0, 5,
            50, 8,
            200, 13,
          ],
          "circle-color": "#e8590c",
          "circle-stroke-color": "#000",
          "circle-stroke-width": 1,
          "circle-opacity": 0.75,
        },
      });
      map.setLayoutProperty("air-permits-layer", "visibility", "none");

      // Resident reports (approved) — colored by category, sized by severity.
      map.addSource("resident-reports", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "resident-reports-layer",
        type: "circle",
        source: "resident-reports",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "severity"], 2], 1, 5, 3, 9],
          "circle-color": REPORT_COLOR_MATCH as unknown as mapboxgl.ExpressionSpecification,
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 1.5,
          "circle-opacity": 0.9,
        },
      });
      map.setLayoutProperty("resident-reports-layer", "visibility", "none");

      map.on("click", "data-centers-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        const st = dcStatus(props.status);
        const notes = props.notes
          ? `<div style="opacity:.8; font-size:12px; margin-top:6px; line-height:1.5;">${escapeHtml(props.notes)}</div>`
          : "";

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:240px;">
      <div style="font-weight:600; margin-bottom:6px;">
        ${props.name ? escapeHtml(props.name) : "Data center"}
      </div>
      <div style="display:inline-flex; align-items:center; gap:6px; font-size:12px;">
        <span style="display:inline-block; width:8px; height:8px; border-radius:9999px; background:${st.color};"></span>
        ${st.label}
      </div>
      ${notes}
      <div style="opacity:.55; font-size:11px; margin-top:6px;">
        Source: ${props.source ? escapeHtml(props.source) : "—"}
      </div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("click", "epa-facilities-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="
      font-size:13px;
      color:#fff;
      background:#111;
      padding:8px 10px;
      border-radius:6px;
      max-width:220px;
    ">
      <div style="font-weight:600; margin-bottom:4px;">
        ${props.name ? escapeHtml(props.name) : "EPA Facility"}
      </div>
      <div style="opacity:.6; font-size:11px;">
        Source: ${props.source ? escapeHtml(props.source) : "—"}
      </div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "data-centers-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "data-centers-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "dc-zoning-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const desc = props.desc ? `<div style="opacity:.8; font-size:12px; margin-top:6px; line-height:1.5;">${escapeHtml(String(props.desc).slice(0, 220))}</div>` : "";
        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.name ? escapeHtml(props.name) : "Zoning district"}${props.zone ? ` (${escapeHtml(props.zone)})` : ""}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:#3bc9db; margin-bottom:2px;">Data centers allowed by special exception</div>
      ${desc}
      <div style="opacity:.5; font-size:11px; margin-top:6px;">Source: Loudoun County zoning</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "dc-zoning-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "dc-zoning-fill", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "county-dc-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const cat = props.category === "Proposed" ? "#e64980" : "#e0a43f";
        const rows = [
          props.status ? `<div style="opacity:.85;">${escapeHtml(props.status)}</div>` : "",
          props.sqft ? `<div style="opacity:.85;">${escapeHtml(Number(props.sqft).toLocaleString())} sq ft</div>` : "",
          props.acres ? `<div style="opacity:.85;">${escapeHtml(Number(props.acres).toFixed(1))} acres</div>` : "",
          props.zoning ? `<div style="opacity:.6; font-size:11px;">Zoning: ${escapeHtml(props.zoning)}${props.district ? ` · ${escapeHtml(props.district)}` : ""}</div>` : "",
          props.cases ? `<div style="opacity:.6; font-size:11px;">Case: ${escapeHtml(props.cases)}</div>` : "",
        ].join("");

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.name ? escapeHtml(props.name) : "Data center parcel"}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:${cat}; margin-bottom:6px;">${props.category === "Proposed" ? "Proposed" : "Existing"} · Loudoun County</div>
      ${rows}
      <div style="opacity:.5; font-size:11px; margin-top:4px;">Source: Loudoun County GIS</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "county-dc-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "county-dc-fill", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "county-subs-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const proposed = props.category === "Proposed";
        const col = proposed ? "#3bc9db" : "#9775fa";
        const rows = [
          props.status ? `<div style="opacity:.85;">${escapeHtml(props.status)}</div>` : "",
          props.acres ? `<div style="opacity:.85;">${escapeHtml(Number(props.acres).toFixed(1))} acres</div>` : "",
          props.application ? `<div style="opacity:.6; font-size:11px;">Application: ${escapeHtml(props.application)}</div>` : "",
          props.zoning ? `<div style="opacity:.6; font-size:11px;">Zoning: ${escapeHtml(props.zoning)}${props.district ? ` · ${escapeHtml(props.district)}` : ""}</div>` : "",
        ].join("");

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:240px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.name ? escapeHtml(props.name) : "Substation"}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:${col}; margin-bottom:6px;">${proposed ? "Proposed" : "Existing"} substation · Loudoun County</div>
      ${rows}
      <div style="opacity:.5; font-size:11px; margin-top:4px;">Source: Loudoun County GIS</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "county-subs-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "county-subs-fill", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "pwc-dc-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const vacant = props.category === "vacant";
        const col = vacant ? "#e64980" : "#e0a43f";
        const rows = [
          props.owner ? `<div style="opacity:.85;">${escapeHtml(props.owner)}</div>` : "",
          props.acres ? `<div style="opacity:.85;">${escapeHtml(Number(props.acres).toFixed(1))} acres</div>` : "",
          props.use ? `<div style="opacity:.6; font-size:11px;">${escapeHtml(props.use)}</div>` : "",
          props.gpin ? `<div style="opacity:.6; font-size:11px;">GPIN: ${escapeHtml(props.gpin)}</div>` : "",
        ].join("");

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.address ? escapeHtml(props.address) : "Data center parcel"}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:${col}; margin-bottom:6px;">${vacant ? "Vacant — designated" : "In data-center use"} · Prince William County</div>
      ${rows}
      <div style="opacity:.5; font-size:11px; margin-top:4px;">Source: Prince William County GIS</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "pwc-dc-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "pwc-dc-fill", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "pwc-zoning-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const rows = [
          props.acres ? `<div style="opacity:.85;">${escapeHtml(Number(props.acres).toLocaleString())} acres</div>` : "",
          props.caseNumber ? `<div style="opacity:.6; font-size:11px;">Case: ${escapeHtml(props.caseNumber)}${props.ordinanceNumber ? ` · ${escapeHtml(props.ordinanceNumber)}` : ""}</div>` : "",
          props.link ? `<div style="margin-top:6px;"><a href="${escapeHtml(props.link)}" target="_blank" rel="noopener noreferrer" style="color:#9775fa; font-size:11px;">Zoning ordinance →</a></div>` : "",
        ].join("");

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.name ? escapeHtml(props.name) : "Data Center Opportunity Zone"}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:#9775fa; margin-bottom:6px;">Data centers encouraged (overlay district)</div>
      ${rows}
      <div style="opacity:.5; font-size:11px; margin-top:6px;">Source: Prince William County zoning</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "pwc-zoning-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "pwc-zoning-fill", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "fairfax-zoning-fill", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const desc = props.type ? `<div style="opacity:.8; font-size:12px; margin-top:4px;">${escapeHtml(String(props.type).toLowerCase())} district</div>` : "";
        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.zone ? escapeHtml(props.zone) : "Industrial district"}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:#f06595; margin-bottom:2px;">Data centers allowed by right</div>
      ${desc}
      <div style="opacity:.5; font-size:11px; margin-top:6px;">Source: Fairfax County zoning</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "fairfax-zoning-fill", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "fairfax-zoning-fill", () => { map.getCanvas().style.cursor = ""; });

      map.on("mouseenter", "epa-facilities-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "epa-facilities-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "power-plants-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        const detailRows = [
          props.fuel ? `<div style="opacity:.85;">Fuel: ${escapeHtml(props.fuel)}</div>` : "",
          props.capacity ? `<div style="opacity:.85;">Capacity: ${escapeHtml(props.capacity)}</div>` : "",
        ].join("");

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:220px;">
      <div style="font-weight:600; margin-bottom:4px;">
        ${props.name ? escapeHtml(props.name) : "Power plant"}
      </div>
      ${detailRows}
      <div style="opacity:.6; font-size:11px; margin-top:4px;">
        Source: ${props.source ? escapeHtml(props.source) : "OpenStreetMap"}
      </div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "power-plants-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "power-plants-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "air-stations-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:220px;">
      <div style="font-weight:600; margin-bottom:4px;">
        ${props.name ? escapeHtml(props.name) : "Monitoring station"}
      </div>
      <div style="opacity:.6; font-size:11px;">
        Source: ${props.source ? escapeHtml(props.source) : "OpenAQ"}
      </div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "air-stations-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "air-stations-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "power-lines-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const voltLabel = props.voltage
          ? `${props.voltage} kV`
          : props.voltClass
          ? escapeHtml(props.voltClass)
          : "Voltage n/a";
        const connects =
          props.from || props.to
            ? `<div style="opacity:.85;">${escapeHtml(props.from || "?")} → ${escapeHtml(props.to || "?")}</div>`
            : "";
        const owner = props.owner
          ? `<div style="opacity:.6; font-size:11px; margin-top:4px;">${escapeHtml(props.owner)}</div>`
          : "";

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:240px;">
      <div style="font-weight:600; margin-bottom:4px;">${voltLabel} transmission line</div>
      ${connects}
      ${props.status ? `<div style="opacity:.85; font-size:12px;">${escapeHtml(props.status)}</div>` : ""}
      ${owner}
      <div style="opacity:.5; font-size:11px; margin-top:4px;">Source: HIFLD</div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "power-lines-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "power-lines-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "substations-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        const detailRows = [
          props.maxVolt ? `<div style="opacity:.85;">Max voltage: ${escapeHtml(String(props.maxVolt))} kV</div>` : "",
          props.lines ? `<div style="opacity:.85;">Connected lines: ${escapeHtml(String(props.lines))}</div>` : "",
          props.status ? `<div style="opacity:.85;">${escapeHtml(props.status)}</div>` : "",
        ].join("");

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:220px;">
      <div style="font-weight:600; margin-bottom:4px;">
        ${props.name ? escapeHtml(props.name) : "Substation"}
      </div>
      ${detailRows}
      <div style="opacity:.6; font-size:11px; margin-top:4px;">
        Source: ${props.source ? escapeHtml(props.source) : "HIFLD"}
      </div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "substations-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "substations-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "proposed-transmission-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};

        const voltLabel = props.voltage ? `${escapeHtml(String(props.voltage))} kV · ` : "";
        const rows = [
          `<div style="opacity:.85; font-size:12px;">${voltLabel}${escapeHtml(props.developer || "")}</div>`,
          props.status ? `<div style="opacity:.85; font-size:12px; margin-top:4px;">Status: ${escapeHtml(props.status)}</div>` : "",
          props.inService ? `<div style="opacity:.85; font-size:12px;">${escapeHtml(props.inService)}</div>` : "",
        ].join("");

        const source =
          props.sourceUrl && props.source
            ? `<div style="margin-top:8px;"><a href="${escapeHtml(props.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="color:#f783ac; font-size:11px; text-decoration:underline;">Route source: ${escapeHtml(props.source)} ↗</a></div>`
            : "";

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:260px;">
      <div style="font-weight:600; margin-bottom:2px;">${escapeHtml(props.project || "Proposed line")}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:#f783ac; margin-bottom:6px;">Proposed route</div>
      ${rows}
      ${source}
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "proposed-transmission-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "proposed-transmission-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "proposed-subs-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:220px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.name ? escapeHtml(props.name) : "Substation"}</div>
      ${props.status ? `<div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:#f06595; margin-bottom:4px;">${escapeHtml(props.status)}</div>` : ""}
      ${props.notes ? `<div style="opacity:.8; font-size:12px; line-height:1.5;">${escapeHtml(props.notes)}</div>` : ""}
      <div style="opacity:.6; font-size:11px; margin-top:4px;">Source: ${props.source ? escapeHtml(props.source) : "PEC"}</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "proposed-subs-layer", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "proposed-subs-layer", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "air-permits-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;

        const rows = [
          props.generators ? `<div style="opacity:.85;">Backup generators: ${escapeHtml(String(props.generators))}</div>` : "",
          props.capacityKw ? `<div style="opacity:.85;">Rated capacity: ${escapeHtml(Math.round(Number(props.capacityKw) / 1000).toLocaleString())} MW</div>` : "",
          props.no2 ? `<div style="opacity:.85;">Permitted NO₂: ${escapeHtml(String(props.no2))} tons/yr</div>` : "",
          props.year ? `<div style="opacity:.6; font-size:11px;">Permit year: ${escapeHtml(String(props.year))}</div>` : "",
        ].join("");
        const link = props.permitUrl
          ? `<div style="margin-top:8px;"><a href="${escapeHtml(props.permitUrl)}" target="_blank" rel="noopener noreferrer" style="color:#ffa94d; font-size:11px; text-decoration:underline;">DEQ permit document ↗</a></div>`
          : "";

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="font-weight:600; margin-bottom:2px;">${props.name ? escapeHtml(props.name) : "Permitted site"}</div>
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:#ffa94d; margin-bottom:6px;">Diesel generator air permit</div>
      ${rows}
      ${link}
      <div style="opacity:.55; font-size:11px; margin-top:4px;">Source: ${props.source ? escapeHtml(props.source) : "VA DEQ"}</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "air-permits-layer", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "air-permits-layer", () => { map.getCanvas().style.cursor = ""; });

      map.on("click", "resident-reports-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const coords = pointCoords(f);
        if (!coords) return;
        const sev = Number(props.severity);
        const date = props.created_at
          ? new Date(String(props.created_at)).toLocaleDateString("en-US", { month: "short", year: "numeric" })
          : "";

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(coords)
          .setHTML(
            `
    <div style="font-size:13px; color:#fff; background:#111; padding:8px 10px; border-radius:6px; max-width:250px;">
      <div style="display:inline-block; font-size:10px; letter-spacing:.04em; text-transform:uppercase; color:${props.catColor || "#e64980"}; margin-bottom:6px;">
        Resident report${props.catLabel ? ` · ${escapeHtml(props.catLabel)}` : ""}${props.sevLabel ? ` · ${escapeHtml(props.sevLabel)}` : ""}
      </div>
      ${props.description ? `<div style="opacity:.9; font-size:12px; line-height:1.5;">${escapeHtml(props.description)}</div>` : ""}
      <div style="opacity:.5; font-size:11px; margin-top:6px;">A neighbor's account${date ? ` · ${escapeHtml(date)}` : ""}${sev ? "" : ""}</div>
    </div>
    `
          )
          .addTo(map);
      });
      map.on("mouseenter", "resident-reports-layer", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "resident-reports-layer", () => { map.getCanvas().style.cursor = ""; });

      // Smoke (daily) source starts empty; we'll set its data after we fetch the URL
      map.addSource("smoke-daily", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "smoke-daily-layer",
        type: "fill",
        source: "smoke-daily",
        paint: {
          "fill-opacity": 0.25,
          "fill-color": [
            "match",
            ["get", "Density"],
            "Heavy",
            "#ff6b6b",
            "Medium",
            "#ffa94d",
            "Light",
            "#ffd43b",
            "#ffd43b",
          ],
        },
      });

      // hidden by default
      map.setLayoutProperty("smoke-daily-layer", "visibility", "none");

      map.on("click", "smoke-daily-layer", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const props = f.properties ?? {};
        const density = props.Density ? escapeHtml(props.Density) : "Unknown";

        new mapboxgl.Popup({ closeButton: true })
          .setLngLat(e.lngLat)
          .setHTML(
            `
    <div style="
      font-size:13px;
      color:#fff;
      background:#111;
      padding:8px 10px;
      border-radius:6px;
      max-width:220px;
    ">
      <div style="font-weight:600; margin-bottom:4px;">
        Smoke plume
      </div>
      <div style="opacity:.85;">
        Density: ${density}
      </div>
      <div style="opacity:.6; font-size:11px; margin-top:4px;">
        Source: NOAA HMS
      </div>
    </div>
    `
          )
          .addTo(map);
      });

      map.on("mouseenter", "smoke-daily-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "smoke-daily-layer", () => {
        map.getCanvas().style.cursor = "";
      });

      // Draw initial radius on default center
      drawRadiusAndCenter(DEFAULT_CENTER, radiusMiles);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Whenever center or radius changes, update map visuals
  useEffect(() => {
    if (!mapRef.current) return;
    if (!mapRef.current.isStyleLoaded()) return;

    drawRadiusAndCenter(center, radiusMiles);
    mapRef.current.easeTo({ center, zoom: Math.max(mapRef.current.getZoom(), 10) });
  }, [center, radiusMiles]);

  useEffect(() => {
    if (!mapRef.current) return;
    fetchLayersWithinRadius(center, radiusMiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center, radiusMiles, showDataCenters, showCountyDc, showHeat, showEpaFacilities, showPowerPlants, showPowerLines, showSubstations, showProposedSubs, showAirPermits, showProposed, showCountySubs, showDcZoning, showPwcDc, showPwcZoning, showFairfaxZoning, showReports, showAirStations]);

  // Pull the most recent data_centers refresh date (stamped daily by the cron job)
  // so the legend's "last updated" line stays current without being hand-edited.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("data_centers")
        .select("last_seen")
        .order("last_seen", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled || error || !data?.last_seen) return;
      setLayersUpdated(formatUpdated(data.last_seen as string));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const run = async () => {
      try {
        setConditionsLoading(true);
        setConditionsError(null);

        const lat = center[1];
        const lng = center[0];

        const [w, a] = await Promise.all([fetchWeather(lat, lng), fetchAirQuality(lat, lng)]);
        setWeather(w);
        setAir(a);
      } catch (e) {
        setConditionsError(e instanceof Error ? e.message : "Failed to load conditions");
        setWeather(null);
        setAir(null);
      } finally {
        setConditionsLoading(false);
      }
    };

    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center]);

  async function fetchSavedPlaces(selectId?: string) {
    if (!user) return;

    const { data } = await supabaseClient
      .from("saved_places")
      .select("id,label,name,lat,lng")
      .order("created_at", { ascending: true });

    const places = (data ?? []) as SavedPlace[];
    setSavedPlaces(places);

    // Keep the current selection if it still exists; otherwise pick one.
    const next =
      selectId ??
      (places.some((p) => p.id === selectedPlaceId) ? selectedPlaceId : null) ??
      places[0]?.id ??
      null;
    setSelectedPlaceId(next);
    if (next) fetchHistory(next);
    else {
      setHistory(null);
      setHistoryStats(null);
    }
  }

  async function fetchHistory(placeId: string) {
    if (!user || !placeId) return;

    const now = new Date();
    const daysAgo = (n: number) => {
      const d = new Date(now);
      d.setDate(now.getDate() - n);
      return d.toISOString().slice(0, 10);
    };
    const today = now.toISOString().slice(0, 10);
    const d7s = daysAgo(7);
    const d30s = daysAgo(30);
    const d60s = daysAgo(60);
    const d90s = daysAgo(90);

    const { data } = await supabaseClient
      .from("daily_conditions")
      .select("date,smoke_present,us_aqi,temp_max_f")
      .eq("place_id", placeId)
      .gte("date", d90s)
      .lte("date", today)
      .order("date", { ascending: false });

    const rows = (data ?? []) as DailyConditionRow[];
    setHistory(rows);

    const smoke = (from: string, to?: string) =>
      rows.filter((r) => r.smoke_present && r.date >= from && (!to || r.date < to)).length;
    const avg = (from: string, to?: string) => {
      const vals = rows
        .filter((r) => r.us_aqi != null && r.date >= from && (!to || r.date < to))
        .map((r) => r.us_aqi as number);
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    };

    const smoke7 = smoke(d7s);
    const smoke30 = smoke(d30s);
    const smoke90 = smoke(d90s);
    const recentSmoke = smoke30;
    const priorSmoke = smoke(d60s, d30s);
    const aqiVals = rows.filter((r) => r.us_aqi != null).map((r) => r.us_aqi as number);
    const avgAqi = aqiVals.length ? Math.round(aqiVals.reduce((a, b) => a + b, 0) / aqiVals.length) : null;
    const peakAqi = aqiVals.length ? Math.max(...aqiVals) : null;

    const recentAqi = avg(d30s);
    const priorAqi = avg(d60s, d30s);

    let smokeTrend: HistoryStats["smokeTrend"] = null;
    if (rows.some((r) => r.date < d30s)) {
      smokeTrend = recentSmoke > priorSmoke ? "worse" : recentSmoke < priorSmoke ? "better" : "flat";
    }

    // Plain-language summary — prefer the AQI comparison, fall back to smoke days.
    let summary: string | null = null;
    if (recentAqi != null && priorAqi != null && Math.abs(recentAqi - priorAqi) >= 4) {
      summary =
        recentAqi < priorAqi
          ? "Air has been cleaner than the previous month."
          : "Air has been worse than the previous month.";
    } else if (smokeTrend === "worse") {
      summary = `${recentSmoke - priorSmoke} more smoke day${recentSmoke - priorSmoke === 1 ? "" : "s"} than the previous month.`;
    } else if (smokeTrend === "better") {
      summary = `${priorSmoke - recentSmoke} fewer smoke day${priorSmoke - recentSmoke === 1 ? "" : "s"} than the previous month.`;
    } else if (rows.length > 0) {
      summary = "Steady compared with the previous month.";
    }

    setHistoryStats({ smoke7, smoke30, smoke90, avgAqi, peakAqi, smokeTrend, summary });
  }

  function selectSavedPlace(place: SavedPlace) {
    setSelectedPlaceId(place.id);
    setSelectedPlace({
      id: place.id,
      place_name: place.name ?? place.label,
      center: [place.lng, place.lat],
    });
    fetchHistory(place.id);
  }

  async function handleSaveLocation() {
    if (!user) {
      setShowLoginPrompt(true);
      return;
    }
    if (!selectedPlace) return;

    const label = saveLabel.trim() || "Home";

    setSavingLocation(true);
    try {
      const { data, error } = await supabaseClient
        .from("saved_places")
        .upsert(
          {
            user_id: user.id,
            label,
            name: selectedPlace.place_name,
            lat: center[1],
            lng: center[0],
          },
          { onConflict: "user_id,label" }
        )
        .select("id")
        .single();

      if (error) throw error;

      const newId = data?.id;
      await fetchSavedPlaces(newId);

      // Backfill ~30 days of conditions so the new place has history right away
      // instead of waiting for the daily cron. Best-effort, in the background.
      if (newId) {
        fetch("/api/conditions/daily-log")
          .then(() => fetchHistory(newId))
          .catch(() => {});
      }
    } catch (error) {
      console.error("Failed to save location:", error);
    } finally {
      setSavingLocation(false);
    }
  }

  async function handleDeletePlace(id: string) {
    if (!user) return;
    try {
      const { error } = await supabaseClient
        .from("saved_places")
        .delete()
        .eq("id", id);
      if (error) throw error;
      await fetchSavedPlaces();
    } catch (error) {
      console.error("Failed to delete place:", error);
    }
  }

  useEffect(() => {
    if (user) {
      fetchSavedPlaces();
    } else {
      setSavedPlaces([]);
      setSelectedPlaceId(null);
      setHistory(null);
      setHistoryStats(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Push data once the style is ready. If data arrives before the style
    // finishes loading, retry on "load" — otherwise the points never render.
    const apply = () => {
      const source = map.getSource("data-centers") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(dataCenters));
      map.setLayoutProperty(
        "data-centers-layer",
        "visibility",
        showDataCenters ? "visible" : "none"
      );
      if (map.getLayer("data-centers-heat")) {
        map.setLayoutProperty("data-centers-heat", "visibility", showHeat ? "visible" : "none");
      }
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [dataCenters, showDataCenters, showHeat]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("dc-zoning") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(dcZoning ?? { type: "FeatureCollection", features: [] });
      const vis = showDcZoning ? "visible" : "none";
      if (map.getLayer("dc-zoning-fill")) map.setLayoutProperty("dc-zoning-fill", "visibility", vis);
      if (map.getLayer("dc-zoning-line")) map.setLayoutProperty("dc-zoning-line", "visibility", vis);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [dcZoning, showDcZoning]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("county-dc") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(countyDc ?? { type: "FeatureCollection", features: [] });
      const vis = showCountyDc ? "visible" : "none";
      if (map.getLayer("county-dc-fill")) map.setLayoutProperty("county-dc-fill", "visibility", vis);
      if (map.getLayer("county-dc-line")) map.setLayoutProperty("county-dc-line", "visibility", vis);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [countyDc, showCountyDc]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("county-subs") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(countySubs ?? { type: "FeatureCollection", features: [] });
      const vis = showCountySubs ? "visible" : "none";
      if (map.getLayer("county-subs-fill")) map.setLayoutProperty("county-subs-fill", "visibility", vis);
      if (map.getLayer("county-subs-line")) map.setLayoutProperty("county-subs-line", "visibility", vis);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [countySubs, showCountySubs]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("pwc-dc") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pwcDc ?? { type: "FeatureCollection", features: [] });
      const vis = showPwcDc ? "visible" : "none";
      if (map.getLayer("pwc-dc-fill")) map.setLayoutProperty("pwc-dc-fill", "visibility", vis);
      if (map.getLayer("pwc-dc-line")) map.setLayoutProperty("pwc-dc-line", "visibility", vis);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [pwcDc, showPwcDc]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("pwc-zoning") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pwcZoning ?? { type: "FeatureCollection", features: [] });
      const vis = showPwcZoning ? "visible" : "none";
      if (map.getLayer("pwc-zoning-fill")) map.setLayoutProperty("pwc-zoning-fill", "visibility", vis);
      if (map.getLayer("pwc-zoning-line")) map.setLayoutProperty("pwc-zoning-line", "visibility", vis);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [pwcZoning, showPwcZoning]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("fairfax-zoning") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(fairfaxZoning ?? { type: "FeatureCollection", features: [] });
      const vis = showFairfaxZoning ? "visible" : "none";
      if (map.getLayer("fairfax-zoning-fill")) map.setLayoutProperty("fairfax-zoning-fill", "visibility", vis);
      if (map.getLayer("fairfax-zoning-line")) map.setLayoutProperty("fairfax-zoning-line", "visibility", vis);
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [fairfaxZoning, showFairfaxZoning]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const source = map.getSource("epa-facilities") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(epaFacilities));
      map.setLayoutProperty(
        "epa-facilities-layer",
        "visibility",
        showEpaFacilities ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [epaFacilities, showEpaFacilities]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const source = map.getSource("power-plants") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(powerPlants));
      map.setLayoutProperty(
        "power-plants-layer",
        "visibility",
        showPowerPlants ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [powerPlants, showPowerPlants]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const source = map.getSource("air-stations") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(airStations));
      map.setLayoutProperty(
        "air-stations-layer",
        "visibility",
        showAirStations ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [airStations, showAirStations]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const source = map.getSource("power-lines") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(powerLines ?? { type: "FeatureCollection", features: [] });
      map.setLayoutProperty(
        "power-lines-layer",
        "visibility",
        showPowerLines ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [powerLines, showPowerLines]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const source = map.getSource("substations") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(substations));
      map.setLayoutProperty(
        "substations-layer",
        "visibility",
        showSubstations ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [substations, showSubstations]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("proposed-subs") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(proposedSubs));
      map.setLayoutProperty("proposed-subs-layer", "visibility", showProposedSubs ? "visible" : "none");
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [proposedSubs, showProposedSubs]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("air-permits") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(pointsToFeatureCollection(airPermits));
      map.setLayoutProperty("air-permits-layer", "visibility", showAirPermits ? "visible" : "none");
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [airPermits, showAirPermits]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      const source = map.getSource("resident-reports") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData({
        type: "FeatureCollection",
        features: reports.map((r) => ({
          type: "Feature" as const,
          properties: {
            category: r.category,
            catColor: categoryColor(r.category),
            catLabel: categoryLabel(r.category),
            severity: r.severity,
            sevLabel: SEVERITY_LABEL[r.severity] ?? null,
            description: r.description ?? null,
            created_at: r.created_at,
          },
          geometry: { type: "Point" as const, coordinates: [r.lng, r.lat] },
        })),
      });
      map.setLayoutProperty("resident-reports-layer", "visibility", showReports ? "visible" : "none");
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [reports, showReports]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      const source = map.getSource("proposed-transmission") as mapboxgl.GeoJSONSource | undefined;
      if (!source) return;
      source.setData(proposed ?? { type: "FeatureCollection", features: [] });
      map.setLayoutProperty(
        "proposed-transmission-layer",
        "visibility",
        showProposed ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [proposed, showProposed]);

  // Fetch the latest NOAA daily smoke GeoJSON once on mount
  useEffect(() => {
    let cancelled = false;

    const loadSmoke = async () => {
      try {
        setSmokeLoading(true);
        const urlRes = await fetch("/api/smoke/latest-url");
        if (!urlRes.ok) throw new Error("Could not resolve smoke data URL");
        const { url } = await urlRes.json();
        if (!url) throw new Error("No smoke data URL available");

        const geoRes = await fetch(url, { cache: "no-store" });
        if (!geoRes.ok) throw new Error("Could not load smoke GeoJSON");
        const geojson = await geoRes.json();

        if (!cancelled) setSmokeData(geojson);
      } catch (e) {
        // Non-fatal: the smoke layer simply stays empty.
        if (!cancelled) console.warn("Smoke layer unavailable:", e);
      } finally {
        if (!cancelled) setSmokeLoading(false);
      }
    };

    loadSmoke();
    return () => {
      cancelled = true;
    };
  }, []);

  // Push smoke data into the map source (retries once the style is ready)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !smokeData) return;

    const apply = () => {
      const source = map.getSource("smoke-daily") as mapboxgl.GeoJSONSource | undefined;
      if (source) source.setData(smokeData);
    };

    if (map.isStyleLoaded()) {
      apply();
    } else {
      map.once("load", apply);
    }
  }, [smokeData]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const apply = () => {
      if (!map.getLayer("smoke-daily-layer")) return;
      map.setLayoutProperty(
        "smoke-daily-layer",
        "visibility",
        showSmoke ? "visible" : "none"
      );
    };

    if (map.isStyleLoaded()) {
      apply();
    } else {
      map.once("load", apply);
    }
  }, [showSmoke]);

  function drawRadiusAndCenter(centerLngLat: [number, number], miles: number) {
    const map = mapRef.current;
    if (!map) return;

    const circle = turf.circle(centerLngLat, milesToKm(miles), {
      steps: 80,
      units: "kilometers",
    });

    const radiusSource = map.getSource("radius") as mapboxgl.GeoJSONSource | undefined;
    if (radiusSource) {
      radiusSource.setData(circle);
    }

    const centerSource = map.getSource("center-point") as mapboxgl.GeoJSONSource | undefined;
    if (centerSource) {
      const centerFc: GeoJSON.FeatureCollection<GeoJSON.Point> = {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: centerLngLat },
          },
        ],
      };
      centerSource.setData(centerFc);
    }
  }

  async function fetchLayersWithinRadius(centerLngLat: [number, number], miles: number) {
    try {
      setLayerError(null);

      const lat = centerLngLat[1];
      const lng = centerLngLat[0];

      // Bounding-box filter. ~69 miles per degree latitude; longitude degrees
      // shrink toward the poles, so scale by cos(latitude).
      const latDelta = miles / 69;
      const lngDelta = miles / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));

      if (showCountyDc) {
        try {
          const res = await fetch(`/api/county-data-centers/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setCountyDc(res.ok && json.ok ? ((json.parcels ?? null) as GeoJSON.FeatureCollection) : null);
        } catch {
          setCountyDc(null);
        }
      } else {
        setCountyDc(null);
      }

      if (showCountySubs) {
        try {
          const res = await fetch(`/api/county-substations/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setCountySubs(res.ok && json.ok ? ((json.substations ?? null) as GeoJSON.FeatureCollection) : null);
        } catch {
          setCountySubs(null);
        }
      } else {
        setCountySubs(null);
      }

      if (showDcZoning) {
        try {
          const res = await fetch(`/api/dc-zoning/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setDcZoning(res.ok && json.ok ? ((json.zones ?? null) as GeoJSON.FeatureCollection) : null);
        } catch {
          setDcZoning(null);
        }
      } else {
        setDcZoning(null);
      }

      if (showPwcDc) {
        try {
          const res = await fetch(`/api/pwc-data-centers/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setPwcDc(res.ok && json.ok ? ((json.dataCenters ?? null) as GeoJSON.FeatureCollection) : null);
        } catch {
          setPwcDc(null);
        }
      } else {
        setPwcDc(null);
      }

      if (showPwcZoning) {
        try {
          const res = await fetch(`/api/pwc-zoning/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setPwcZoning(res.ok && json.ok ? ((json.zones ?? null) as GeoJSON.FeatureCollection) : null);
        } catch {
          setPwcZoning(null);
        }
      } else {
        setPwcZoning(null);
      }

      if (showFairfaxZoning) {
        try {
          const res = await fetch(`/api/fairfax-zoning/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setFairfaxZoning(res.ok && json.ok ? ((json.zones ?? null) as GeoJSON.FeatureCollection) : null);
        } catch {
          setFairfaxZoning(null);
        }
      } else {
        setFairfaxZoning(null);
      }

      // Data centers feed both the dots and the heatmap, so load them when
      // either is on.
      if (showDataCenters || showHeat) {
        const { data, error } = await supabase
          .from("data_centers")
          .select("id,name,status,lat,lng,source,notes")
          .gte("lat", lat - latDelta)
          .lte("lat", lat + latDelta)
          .gte("lng", lng - lngDelta)
          .lte("lng", lng + lngDelta)
          .limit(2000);

        if (error) throw error;
        setDataCenters((data ?? []) as PointItem[]);
      } else {
        setDataCenters([]);
      }

      // On-demand layers are proxied per view (the national datasets are far
      // too large to mirror). Each is guarded independently so one failing
      // layer doesn't blank the others.
      if (showEpaFacilities) {
        setEpaFacilities(
          await fetchNearby("/api/facilities/nearby", lat, lng, miles, "facilities")
        );
      } else {
        setEpaFacilities([]);
      }

      if (showPowerPlants) {
        setPowerPlants(
          await fetchNearby("/api/power-plants/nearby", lat, lng, miles, "plants")
        );
      } else {
        setPowerPlants([]);
      }

      if (showAirStations) {
        // Silent on failure: this layer no-ops until OPENAQ_API_KEY is set.
        setAirStations(
          await fetchNearby("/api/air-stations/nearby", lat, lng, miles, "stations", true)
        );
      } else {
        setAirStations([]);
      }

      if (showPowerLines) {
        setPowerLines(await fetchLines("/api/power-lines/nearby", lat, lng, miles));
      } else {
        setPowerLines(null);
      }

      if (showProposed) {
        setProposed(await fetchLines("/api/proposed-lines/nearby", lat, lng, miles));
      } else {
        setProposed(null);
      }

      if (showSubstations) {
        setSubstations(
          await fetchNearby("/api/substations/nearby", lat, lng, miles, "substations")
        );
      } else {
        setSubstations([]);
      }

      if (showProposedSubs) {
        setProposedSubs(
          await fetchNearby("/api/proposed-substations/nearby", lat, lng, miles, "proposedSubstations")
        );
      } else {
        setProposedSubs([]);
      }

      if (showAirPermits) {
        setAirPermits(
          await fetchNearby("/api/air-permits/nearby", lat, lng, miles, "airPermits")
        );
      } else {
        setAirPermits([]);
      }

      if (showReports) {
        try {
          const res = await fetch(`/api/impact-reports/nearby?lat=${lat}&lng=${lng}&radius=${miles}`);
          const json = await res.json();
          setReports(res.ok && json.ok ? ((json.reports ?? []) as ImpactReport[]) : []);
        } catch {
          setReports([]);
        }
      } else {
        setReports([]);
      }
    } catch (e) {
      setLayerError(e instanceof Error ? e.message : "Failed to load map layers");
    }
  }

  async function fetchLines(
    path: string,
    lat: number,
    lng: number,
    miles: number
  ): Promise<GeoJSON.FeatureCollection | null> {
    try {
      const res = await fetch(`${path}?lat=${lat}&lng=${lng}&radius=${miles}`);
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json?.error ?? "Request failed");
      return (json.lines ?? null) as GeoJSON.FeatureCollection | null;
    } catch (e) {
      setLayerError(e instanceof Error ? e.message : "Failed to load line layer");
      return null;
    }
  }

  async function fetchNearby(
    path: string,
    lat: number,
    lng: number,
    miles: number,
    key: "facilities" | "plants" | "stations" | "substations" | "proposedSubstations" | "airPermits",
    silent = false
  ): Promise<PointItem[]> {
    try {
      const res = await fetch(`${path}?lat=${lat}&lng=${lng}&radius=${miles}`);
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json?.error ?? "Request failed");
      }
      return (json[key] ?? []) as PointItem[];
    } catch (e) {
      if (!silent) {
        setLayerError(e instanceof Error ? e.message : "Failed to load a map layer");
      }
      return [];
    }
  }

  function cToF(c: number) {
    return (c * 9) / 5 + 32;
  }
  function msToMph(ms: number) {
    return ms * 2.236936;
  }

  async function fetchWeather(lat: number, lng: number) {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min` +
      `&temperature_unit=celsius&wind_speed_unit=ms` +
      `&timezone=auto`;

    const res = await fetch(url);
    if (!res.ok) throw new Error("Weather request failed");
    const data = await res.json();

    const tempF = data?.current?.temperature_2m != null ? cToF(data.current.temperature_2m) : null;
    const humidity = data?.current?.relative_humidity_2m ?? null;
    const windMph = data?.current?.wind_speed_10m != null ? msToMph(data.current.wind_speed_10m) : null;

    const todayHighF =
      data?.daily?.temperature_2m_max?.[0] != null ? cToF(data.daily.temperature_2m_max[0]) : null;
    const todayLowF =
      data?.daily?.temperature_2m_min?.[0] != null ? cToF(data.daily.temperature_2m_min[0]) : null;

    return { tempF, humidity, windMph, todayHighF, todayLowF };
  }

  async function fetchAirQuality(lat: number, lng: number) {
    const url =
      `https://air-quality-api.open-meteo.com/v1/air-quality` +
      `?latitude=${lat}&longitude=${lng}` +
      `&current=pm2_5,pm10,us_aqi,aerosol_optical_depth,dust` +
      `&timezone=auto`;

    const res = await fetch(url);
    if (!res.ok) throw new Error("Air quality request failed");
    const data = await res.json();

    const pm25 = data?.current?.pm2_5 ?? null;
    const pm10 = data?.current?.pm10 ?? null;
    const usAqi = data?.current?.us_aqi ?? null;
    const aod = data?.current?.aerosol_optical_depth ?? null;
    const dust = data?.current?.dust ?? null;

    return { pm25, pm10, usAqi, aod, dust };
  }

  function smokeSignal(a: typeof air) {
    if (!a) return { label: "—", level: "unknown" as const };

    // Conservative, MVP thresholds. We'll refine later.
    const pm25 = a.pm25 ?? 0;
    const aod = a.aod ?? 0;

    // If AQI is available, we can use it as a stronger signal too.
    const aqi = a.usAqi ?? null;

    // Basic heuristic
    const likely = pm25 >= 25 || aod >= 0.5 || (aqi != null && aqi >= 120);
    const possible = pm25 >= 15 || aod >= 0.3 || (aqi != null && aqi >= 80);

    if (likely) return { label: "Likely smoky", level: "high" as const };
    if (possible) return { label: "Possible smoke", level: "medium" as const };
    return { label: "No smoke signal", level: "low" as const };
  }

  // Search with a light debounce
  useEffect(() => {
    // Skip the re-search triggered by filling the input after a selection.
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }

    if (!query || query.trim().length < 3) {
      setResults([]);
      setSearchError(null);
      return;
    }

    const t = setTimeout(async () => {
      try {
        setIsSearching(true);
        setSearchError(null);
        const r = await geocode(query.trim());
        setResults(r);
      } catch (e) {
        setSearchError(e instanceof Error ? e.message : "Search failed");
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(t);
  }, [query]);

  function selectResult(r: GeocodeFeature) {
    skipSearchRef.current = true;
    setSelectedPlace(r);
    setResults([]);
    setQuery(r.place_name);
  }

  return (
    <div className="w-full lg:min-h-[calc(100vh-64px)] flex flex-col lg:flex-row">
      {/* Left panel (below the map on mobile, beside it on desktop) */}
      <div className="w-full lg:max-w-md border-b lg:border-b-0 lg:border-r border-line p-4 sm:p-5 space-y-5 lg:overflow-y-auto lg:max-h-[calc(100vh-64px)] order-1 lg:order-1">
        <div className="space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand">
            Find a place
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results.length > 0) {
                e.preventDefault();
                selectResult(results[0]);
              }
            }}
            placeholder="Address, city, ZIP"
            aria-label="Search for a place"
            className="w-full rounded-lg border border-line bg-hover px-3 py-2 outline-none placeholder:text-ink-faint focus:border-ink-faint transition-colors"
          />
          <div className="text-xs opacity-70">
            {isSearching ? "Searching…" : searchError ? searchError : " "}
          </div>

          {results.length > 0 && (
            <div className="rounded-lg border border-line overflow-hidden bg-hover">
              {results.map((r) => (
                <button
                  key={r.id}
                  onClick={() => selectResult(r)}
                  className="w-full text-left px-3 py-2 hover:bg-surface-2 border-b border-line-soft last:border-b-0 transition-colors"
                >
                  <div className="text-sm">{r.place_name}</div>
                </button>
              ))}
            </div>
          )}

          {!isSearching &&
            !searchError &&
            query.trim().length >= 3 &&
            results.length === 0 &&
            query.trim() !== selectedPlace?.place_name?.trim() && (
              <div className="text-xs opacity-60 px-1">
                No matches found. Try a city, ZIP, or full address.
              </div>
            )}
        </div>

        <div className="space-y-2 pt-4 border-t border-line">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand">
            Within radius
          </div>
          <div className="flex gap-2 flex-wrap">
            {RADIUS_OPTIONS_MILES.map((m) => (
              <button
                key={m}
                onClick={() => setRadiusMiles(m)}
                className={`px-3 py-1.5 rounded-full border text-sm transition-colors ${
                  radiusMiles === m
                    ? "border-brand/50 bg-brand/15 text-brand"
                    : "border-line hover:border-ink-faint"
                }`}
              >
                {m} mi
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1 pt-4 border-t border-line">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand mb-1">
            Show on the map
          </div>

          {[
            {
              group: "Data centers",
              items: [
                { color: "#ecab3f", label: "Data centers", checked: showDataCenters, set: setShowDataCenters },
                { color: "#e0a43f", label: "Data centers (Loudoun)", checked: showCountyDc, set: setShowCountyDc },
                { color: "#e0a43f", label: "Data centers (Prince William)", checked: showPwcDc, set: setShowPwcDc },
                { color: "#fd8d3c", label: "Data center heat", checked: showHeat, set: setShowHeat },
              ],
            },
            {
              group: "Where they can go (zoning)",
              items: [
                { color: "#0b7285", label: "Data-center zoning (Loudoun)", checked: showDcZoning, set: setShowDcZoning },
                { color: "#5f3dc4", label: "Data-center zoning (Prince William)", checked: showPwcZoning, set: setShowPwcZoning },
                { color: "#c2255c", label: "Data-center zoning (Fairfax)", checked: showFairfaxZoning, set: setShowFairfaxZoning },
              ],
            },
            {
              group: "Power grid",
              items: [
                { color: "#e0944a", label: "Transmission lines", checked: showPowerLines, set: setShowPowerLines },
                { color: "#b197d6", label: "Substations", checked: showSubstations, set: setShowSubstations },
                { color: "#7048e8", label: "Substations (Loudoun)", checked: showCountySubs, set: setShowCountySubs },
                { color: "#f06595", label: "Proposed substations", checked: showProposedSubs, set: setShowProposedSubs },
                { color: "#e64980", label: "Proposed projects", checked: showProposed, set: setShowProposed },
                { color: "#51cf66", label: "Power plants", checked: showPowerPlants, set: setShowPowerPlants },
              ],
            },
            {
              group: "Air & emissions",
              items: [
                { color: "#e8590c", label: "Diesel generator permits", checked: showAirPermits, set: setShowAirPermits },
                { color: "#4dabf7", label: "EPA facilities", checked: showEpaFacilities, set: setShowEpaFacilities },
                { color: "#22b8cf", label: "Air-quality stations", checked: showAirStations, set: setShowAirStations },
                { color: "#ffa94d", label: "Smoke", checked: showSmoke, set: setShowSmoke },
              ],
            },
            {
              group: "Community",
              items: [
                { color: "#fa5252", label: "Resident reports", checked: showReports, set: setShowReports },
              ],
            },
          ].map((section) => (
            <div key={section.group} className="pt-1.5 first:pt-0">
              <div className="text-[10px] uppercase tracking-[0.1em] font-mono opacity-65 pb-0.5">
                {section.group}
              </div>
              {section.items.map((layer) => (
                <div key={layer.label}>
                  <label className="flex items-center justify-between py-1.5 cursor-pointer group">
                    <span className="text-sm flex items-center gap-2.5">
                      <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: layer.color }} />
                      {layer.label}
                    </span>
                    <span className="relative inline-flex items-center shrink-0">
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={layer.checked}
                        onChange={(e) => layer.set(e.target.checked)}
                        aria-label={`Toggle ${layer.label}`}
                      />
                      <span className="block w-9 h-5 rounded-full bg-surface-2 peer-checked:bg-brand transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-ground" />
                      <span className="pointer-events-none absolute left-[3px] top-1/2 -translate-y-1/2 translate-x-0 peer-checked:translate-x-4 w-3.5 h-3.5 rounded-full bg-ink shadow-sm transition-transform" />
                    </span>
                  </label>

                  {layer.label === "Data centers" && showDataCenters && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 pl-5 pb-1.5 text-[11px] opacity-70">
                      {[
                        { c: "#ecab3f", l: "Proposed" },
                        { c: "#cf7d4a", l: "Under construction" },
                        { c: "#b7a582", l: "Operating" },
                        { c: "#7c766c", l: "Cancelled" },
                      ].map((s) => (
                        <span key={s.l} className="inline-flex items-center gap-1">
                          <span className="inline-block w-2 h-2 rounded-full" style={{ background: s.c }} />
                          {s.l}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}

          <div className="text-xs opacity-70 pt-2 leading-relaxed">
            Smoke is a daily NOAA satellite layer.
            {smokeLoading
              ? " Loading plumes…"
              : smokeData?.features?.length != null
              ? ` ${smokeData.features.length} plume${smokeData.features.length === 1 ? "" : "s"} loaded.`
              : ""}
          </div>

          {showProposed && (
            <div className="text-xs opacity-70 leading-relaxed">
              Proposed routes are digitized by the Piedmont Environmental Council
              from PJM / Dominion filings. Tap a line for its project and source.
            </div>
          )}

          {showAirPermits && (
            <div className="text-xs opacity-70 leading-relaxed">
              Diesel-generator air permits are from Virginia DEQ (via PEC); marker
              size scales with generator count. Tap for emissions and the permit.
            </div>
          )}

          {showReports && (
            <div className="text-xs opacity-70 leading-relaxed">
              Resident reports are neighbors&apos; first-hand accounts (moderated, not verified).{" "}
              <Link href="/report" className="text-brand hover:text-brand-strong underline underline-offset-2">Report an impact →</Link>
            </div>
          )}

          {showCountyDc && (
            <div className="text-xs opacity-70 leading-relaxed">
              County parcels are Loudoun County&apos;s official data-center layer (gold = existing, pink =
              proposed). Tap a parcel for status, square footage, and zoning case.
            </div>
          )}

          {showCountySubs && (
            <div className="text-xs opacity-70 leading-relaxed">
              County substations are Loudoun County&apos;s official layer (violet = existing, teal =
              proposed). Tap one for status, acreage, and its application case.
            </div>
          )}

          {showDcZoning && (
            <div className="text-xs opacity-70 leading-relaxed">
              Shaded areas are Loudoun zoning districts where a data center can be proposed by special
              exception (county criterion). Tap one for the district and its description.
            </div>
          )}

          {showPwcDc && (
            <div className="text-xs opacity-70 leading-relaxed">
              Prince William parcels the county classifies for data-center use (gold = in use, pink =
              vacant land designated for it). Tap a parcel for owner, acreage, and use.
            </div>
          )}

          {showPwcZoning && (
            <div className="text-xs opacity-70 leading-relaxed">
              Shaded area is Prince William&apos;s Data Center Opportunity Zone Overlay — where data
              centers are encouraged by the county. Tap it for the ordinance.
            </div>
          )}

          {showFairfaxZoning && (
            <div className="text-xs opacity-70 leading-relaxed">
              Shaded areas are Fairfax I-5 / I-6 districts, where data centers are allowed by right
              (county criterion). Tap one for the district.
            </div>
          )}

          {layerError && <div className="text-xs text-clay">{layerError}</div>}

          <div className="text-xs opacity-70">
            {dataCenters.length} data centers in view
            {showCountyDc ? `, ${countyDc?.features.length ?? 0} county parcels` : ""}
            {showCountySubs ? `, ${countySubs?.features.length ?? 0} county substations` : ""}
            {showDcZoning ? `, ${dcZoning?.features.length ?? 0} SPEX zoning areas` : ""}
            {showPwcDc ? `, ${pwcDc?.features.length ?? 0} PW data-center parcels` : ""}
            {showPwcZoning ? `, ${pwcZoning?.features.length ?? 0} PW opportunity zone` : ""}
            {showFairfaxZoning ? `, ${fairfaxZoning?.features.length ?? 0} Fairfax I-5/I-6 areas` : ""}
            {showEpaFacilities ? `, ${epaFacilities.length} EPA facilities` : ""}
            {showPowerPlants ? `, ${powerPlants.length} power plants` : ""}
            {showPowerLines ? `, ${powerLines?.features.length ?? 0} transmission lines` : ""}
            {showSubstations ? `, ${substations.length} substations` : ""}
            {showProposedSubs ? `, ${proposedSubs.length} proposed substations` : ""}
            {showAirPermits ? `, ${airPermits.length} generator permits` : ""}
            {showProposed ? `, ${proposed?.features.length ?? 0} proposed-line segments` : ""}
            {showReports ? `, ${reports.length} resident reports` : ""}
            {showAirStations ? `, ${airStations.length} air stations` : ""}
          </div>

          <div className="text-xs opacity-45 pt-2 border-t border-line">
            {layersUpdated ? `Data refreshed ${layersUpdated} · ` : ""}
            <Link href="/methodology" className="hover:text-brand">Sources</Link>
          </div>
        </div>

        <div className="space-y-2 pt-4 border-t border-line">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand">
            Air &amp; weather
          </div>

          <div className="rounded-lg border border-line bg-hover p-3 text-sm space-y-2">
            {conditionsLoading && <div className="opacity-70">Loading conditions…</div>}

            {conditionsError && <div className="text-xs text-red-400">{conditionsError}</div>}

            {!conditionsLoading && !conditionsError && (
              <>
                <div className="flex items-center justify-between">
                  <div className="opacity-80">Temp</div>
                  <div>
                    {weather?.tempF != null ? `${Math.round(weather.tempF)}°F` : "—"}
                    <span className="opacity-60">
                      {weather?.todayHighF != null && weather?.todayLowF != null
                        ? `  (H ${Math.round(weather.todayHighF)} / L ${Math.round(weather.todayLowF)})`
                        : ""}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="opacity-80">Humidity</div>
                  <div>{weather?.humidity != null ? `${Math.round(weather.humidity)}%` : "—"}</div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="opacity-80">Wind</div>
                  <div>{weather?.windMph != null ? `${Math.round(weather.windMph)} mph` : "—"}</div>
                </div>

                <div className="border-t border-line pt-2 flex items-center justify-between">
                  <div className="opacity-80">Air</div>
                  <div className="text-right">
                    {air?.usAqi != null ? (
                      <div className="flex items-center gap-2 justify-end">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full"
                          style={{ background: aqiCategory(air.usAqi).color }}
                        />
                        <span>AQI {Math.round(air.usAqi)}</span>
                        <span className="opacity-60 text-xs">
                          {aqiCategory(air.usAqi).label}
                        </span>
                      </div>
                    ) : air?.pm25 != null ? (
                      `PM2.5 ${air.pm25}`
                    ) : (
                      "—"
                    )}
                  </div>
                </div>

                {showSmoke && (
                  <div className="border-t border-line pt-2 flex items-center justify-between">
                    <div className="opacity-80">Smoke</div>
                    <div>{smokeSignal(air).label}</div>
                  </div>
                )}

                {showSmoke && air?.pm25 != null && (
                  <div className="text-xs opacity-60">
                    Based on PM2.5 and atmospheric aerosol indicators.
                  </div>
                )}

                <div className="text-xs opacity-60">
                  Air values are modeled estimates from Open-Meteo. For urgent
                  decisions, use official local alerts.
                </div>
              </>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-line text-sm space-y-1">
          <div className="flex items-center justify-between mb-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand">This place</div>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setCopiedToast(true);
                  setTimeout(() => setCopiedToast(false), 2000);
                } catch (err) {
                  console.error("Failed to copy:", err);
                }
              }}
              className="text-xs px-2 py-1 border border-line rounded hover:border-brand/50 hover:text-brand transition-colors"
            >
              Share
            </button>
          </div>
          <div className="opacity-85">
            {selectedPlace ? selectedPlace.place_name : "Search an address to center the map"}
          </div>
          <div className="opacity-70">
            Center: {center[1].toFixed(4)}, {center[0].toFixed(4)}
          </div>
          {selectedPlace && user && (
            <div className="mt-3 space-y-2">
              <div className="flex gap-1 flex-wrap">
                {PLACE_LABEL_PRESETS.map((p) => (
                  <button
                    key={p}
                    onClick={() => setSaveLabel(p)}
                    className={`px-2 py-1 rounded-full border text-xs transition-colors ${
                      saveLabel === p
                        ? "border-ink-faint bg-surface-2"
                        : "border-line hover:border-ink-faint"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                value={saveLabel}
                onChange={(e) => setSaveLabel(e.target.value)}
                placeholder="Label (e.g. Home)"
                aria-label="Place label"
                className="w-full rounded-lg border border-line bg-hover px-3 py-2 text-xs outline-none placeholder:text-ink-faint focus:border-ink-faint transition-colors"
              />
              <button
                onClick={handleSaveLocation}
                disabled={savingLocation}
                className="w-full px-3 py-2 text-xs border border-line rounded-lg hover:border-ink-faint transition-colors disabled:opacity-50"
              >
                {savingLocation
                  ? "Saving..."
                  : `Save as “${saveLabel.trim() || "Home"}”`}
              </button>
            </div>
          )}
          {selectedPlace && !user && (
            <button
              onClick={handleSaveLocation}
              className="mt-3 w-full px-3 py-2 text-xs border border-line rounded-lg hover:border-brand/50 hover:text-brand transition-colors"
            >
              Save this place
            </button>
          )}
        </div>

        <NearbyDecisions lat={center[1]} lng={center[0]} />

        {showLoginPrompt && (
          <div className="rounded-lg border border-line bg-surface-2 p-4 space-y-3">
            <div className="font-medium text-sm">Sign in to save places</div>
            <p className="text-xs opacity-80">
              Create a free account to save places, see their history, and get alerts when
              something new is proposed nearby.
            </p>
            <div className="flex gap-2">
              <Link
                href="/login"
                className="flex-1 px-4 py-2 bg-brand text-brand-ink rounded-lg font-medium hover:bg-brand-strong transition-colors text-center text-sm"
              >
                Sign in
              </Link>
              <button
                onClick={() => setShowLoginPrompt(false)}
                className="px-4 py-2 border border-line rounded-lg hover:border-ink-faint transition-colors text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {user && savedPlaces.length > 0 && (
          <div className="pt-4 border-t border-line text-sm space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-brand">My places</div>
            <div className="space-y-1">
              {savedPlaces.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-lg border px-2 py-1.5 transition-colors ${
                    selectedPlaceId === p.id
                      ? "border-ink-faint bg-surface-2"
                      : "border-line hover:border-line"
                  }`}
                >
                  <button
                    onClick={() => selectSavedPlace(p)}
                    className="text-left flex-1 min-w-0"
                  >
                    <div className="text-xs font-medium">{p.label}</div>
                    {p.name && (
                      <div className="text-[11px] opacity-60 truncate">{p.name}</div>
                    )}
                  </button>
                  <button
                    onClick={() => handleDeletePlace(p.id)}
                    aria-label={`Delete ${p.label}`}
                    className="ml-2 text-sm opacity-50 hover:opacity-100 px-1 leading-none"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {user && selectedPlaceId && historyStats && (
          <div className="rounded-lg border border-line bg-hover p-3 text-sm space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-medium">
                {savedPlaces.find((p) => p.id === selectedPlaceId)?.label ?? "Place"} history
              </div>
              <button
                className="text-xs underline opacity-80 hover:opacity-100"
                onClick={async () => {
                  await fetch("/api/conditions/daily-log");
                  if (selectedPlaceId) await fetchHistory(selectedPlaceId);
                }}
              >
                Refresh
              </button>
            </div>
            {historyStats.summary && (
              <div className="flex items-start gap-2">
                {historyStats.smokeTrend && (
                  <span
                    style={{
                      color:
                        historyStats.smokeTrend === "worse"
                          ? "#ff6b6b"
                          : historyStats.smokeTrend === "better"
                          ? "#51cf66"
                          : "#868e96",
                    }}
                  >
                    {historyStats.smokeTrend === "worse"
                      ? "↑"
                      : historyStats.smokeTrend === "better"
                      ? "↓"
                      : "→"}
                  </span>
                )}
                <span className="opacity-90 text-xs leading-relaxed">{historyStats.summary}</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 text-center pt-1">
              {[
                { k: "Smoke 7d", v: historyStats.smoke7 },
                { k: "Smoke 30d", v: historyStats.smoke30 },
                { k: "Smoke 90d", v: historyStats.smoke90 },
              ].map((s) => (
                <div key={s.k} className="rounded-lg bg-hover py-2">
                  <div className="text-base font-semibold">{s.v}</div>
                  <div className="text-[10px] uppercase tracking-wide opacity-50">{s.k}</div>
                </div>
              ))}
            </div>

            {(historyStats.avgAqi != null || historyStats.peakAqi != null) && (
              <div className="pt-1">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="opacity-60">AQI · last 90 days</span>
                  <span className="opacity-80">
                    {historyStats.avgAqi != null ? `avg ${historyStats.avgAqi}` : ""}
                    {historyStats.peakAqi != null ? ` · peak ${historyStats.peakAqi}` : ""}
                  </span>
                </div>
                {history && (
                  <Sparkline values={[...history].reverse().map((r) => r.us_aqi)} />
                )}
              </div>
            )}

            {history && history.length > 0 && (
              <div className="pt-2 border-t border-line space-y-1">
                <div className="text-xs opacity-60">Last 10 days</div>
                {history.slice(0, 10).map((r) => (
                  <div key={r.date} className="flex justify-between text-xs">
                    <div className="opacity-80">{r.date}</div>
                    <div className="opacity-80">
                      {r.smoke_present ? "Smoke" : "—"}{" "}
                      {r.us_aqi != null ? `• AQI ${r.us_aqi}` : ""}{" "}
                      {r.temp_max_f != null ? `• High ${Math.round(r.temp_max_f)}°` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!user && (
          <div className="rounded-lg border border-line bg-hover p-3 text-sm">
            <div className="font-medium mb-2">Saved places</div>
            <p className="text-xs opacity-70 mb-3">
              Sign in to save your places, track their history, and get alerts when a data
              center is proposed nearby.
            </p>
            <Link
              href="/login"
              className="inline-block px-4 py-2 bg-brand text-brand-ink rounded-lg font-medium hover:bg-brand-strong transition-colors text-xs"
            >
              Sign in
            </Link>
          </div>
        )}

        <RecentChanges />
      </div>

      {/* Map (full width on top on mobile, fills the right side on desktop) */}
      <div className="relative w-full h-[54vh] lg:h-auto lg:flex-1 order-2 lg:order-2">
        <div ref={mapContainerRef} className="w-full h-full" />
        
        {/* Copied Toast */}
        {copiedToast && (
          <div className="absolute top-4 right-4 bg-brand text-brand-ink px-4 py-2 rounded-lg shadow-lg text-sm font-medium z-50">
            Copied!
          </div>
        )}
      </div>
    </div>
  );
}