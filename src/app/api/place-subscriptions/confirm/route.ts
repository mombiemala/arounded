import { createClient } from "@supabase/supabase-js";
import { verifySubConfirmToken } from "@/lib/alertToken";

export const dynamic = "force-dynamic";

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function page(message: string): Response {
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><title>Arounded alerts</title></head>
  <body style="margin:0;background:#000;color:#fff;font-family:-apple-system,Segoe UI,Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;">
    <div style="max-width:420px;padding:32px;text-align:center;">
      <div style="font-size:20px;font-weight:700;margin-bottom:8px;">Arounded</div>
      <p style="opacity:.85;line-height:1.6;">${message}</p>
      <a href="/" style="display:inline-block;margin-top:12px;color:#33c4d4;">Back to Arounded</a>
    </div>
  </body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const id = verifySubConfirmToken(token);
  if (!id) {
    return page("That confirmation link isn't valid. Try subscribing again from the app.");
  }

  try {
    const supabase = getSupabase();
    const now = new Date().toISOString();
    // Confirm and set the high-water mark to now, so the first digest only
    // includes changes that happen after confirmation (no backlog blast).
    const { data, error } = await supabase
      .from("place_subscriptions")
      .update({ confirmed_at: now, last_change_seen: now, unsubscribed_at: null, updated_at: now })
      .eq("id", id)
      .select("label")
      .maybeSingle();
    if (error) throw error;
    if (!data) return page("We couldn't find that subscription. Try subscribing again from the app.");
    return page(
      `You're subscribed. We'll email you when something changes near <strong>${
        String(data.label ?? "your address").replace(/</g, "&lt;")
      }</strong>. You can unsubscribe from any alert email.`
    );
  } catch {
    return page("Something went wrong confirming your alerts. Please try again from the app.");
  }
}
