import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const SIZE = { width: 1200, height: 630 };

function parsePlace(a: string | null): { name: string; lat: number; lng: number } | null {
  if (!a) return null;
  const parts = a.split(",");
  const lat = parseFloat(parts[0]);
  const lng = parseFloat(parts[1]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  const encoded = parts.slice(2).join(",");
  let name = "";
  try {
    name = encoded ? decodeURIComponent(encoded) : "";
  } catch {
    name = encoded;
  }
  return { name: name || `${lat.toFixed(3)}, ${lng.toFixed(3)}`, lat, lng };
}

type Counts = { proposed: number; construction: number; operating: number; total: number };

async function dataCentersNear(lat: number, lng: number, radius: number): Promise<Counts | null> {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder"
    );
    const latD = radius / 69;
    const lngD = radius / (69 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    const { data, error } = await supabase
      .from("data_centers")
      .select("status")
      .gte("lat", lat - latD)
      .lte("lat", lat + latD)
      .gte("lng", lng - lngD)
      .lte("lng", lng + lngD);
    if (error || !data) return null;
    const c: Counts = { proposed: 0, construction: 0, operating: 0, total: data.length };
    for (const r of data as { status: string }[]) {
      if (r.status === "proposed") c.proposed++;
      else if (r.status === "construction" || r.status === "expanding") c.construction++;
      else if (r.status === "operational") c.operating++;
    }
    return c;
  } catch {
    return null;
  }
}

function Stat({ value, label, color }: { value: string; label: string; color: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
      <div style={{ fontSize: "72px", fontWeight: 800, color, lineHeight: 1, letterSpacing: "-2px" }}>{value}</div>
      <div style={{ fontSize: "24px", color: "#b7ab99" }}>{label}</div>
    </div>
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const place = parsePlace(searchParams.get("a"));
  const rRaw = parseInt(searchParams.get("r") ?? "5", 10);
  const r = [3, 5, 10].includes(rRaw) ? rRaw : 5;

  // Generic fallback card when there's no address.
  if (!place) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", background: "#141210", padding: "72px", fontFamily: "sans-serif" }}>
          <div style={{ fontSize: "26px", color: "#a3b579", fontWeight: 600, letterSpacing: "2px", display: "flex" }}>WHAT&apos;S AROUND THIS ADDRESS</div>
          <div style={{ fontSize: "76px", fontWeight: 800, color: "#f2efe9", letterSpacing: "-2px", marginTop: "20px", display: "flex" }}>The real facts around a place.</div>
        </div>
      ),
      { ...SIZE }
    );
  }

  const dc = await dataCentersNear(place.lat, place.lng, r);
  const name = place.name.length > 46 ? `${place.name.slice(0, 44)}…` : place.name;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#141210",
          padding: "68px 72px",
          fontFamily: "sans-serif",
        }}
      >
        {/* header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div style={{ width: "20px", height: "20px", borderRadius: "999px", background: "#a3b579", display: "flex" }} />
            <div style={{ fontSize: "30px", fontWeight: 700, color: "#f2efe9", letterSpacing: "-0.5px" }}>Arounded</div>
          </div>
          <div style={{ fontSize: "24px", color: "#8a8175", display: "flex" }}>within {r} miles</div>
        </div>

        {/* address */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div style={{ fontSize: "24px", color: "#a3b579", fontWeight: 600, letterSpacing: "2px", display: "flex" }}>WHAT&apos;S AROUND</div>
          <div style={{ fontSize: "64px", fontWeight: 800, color: "#f2efe9", lineHeight: 1.05, letterSpacing: "-1.5px", maxWidth: "1056px", display: "flex" }}>{name}</div>
        </div>

        {/* stats */}
        {dc && dc.total > 0 ? (
          <div style={{ display: "flex", gap: "72px", alignItems: "flex-end" }}>
            <Stat value={String(dc.proposed)} label="Proposed data centers" color="#ecab3f" />
            <Stat value={String(dc.construction)} label="Under construction" color="#cf7d4a" />
            <Stat value={String(dc.operating)} label="Operating" color="#b7a582" />
            <div style={{ display: "flex", marginLeft: "auto", fontSize: "22px", color: "#8a8175", alignItems: "flex-end", paddingBottom: "8px" }}>Every source named.</div>
          </div>
        ) : (
          <div style={{ fontSize: "30px", color: "#b7ab99", display: "flex" }}>
            Data centers, the power grid, backup-generator emissions, air &amp; pending decisions — every source named.
          </div>
        )}
      </div>
    ),
    { ...SIZE }
  );
}
