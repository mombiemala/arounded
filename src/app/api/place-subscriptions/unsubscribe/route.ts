import { createClient } from "@supabase/supabase-js";
import { verifySubUnsubToken } from "@/lib/alertToken";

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
  const id = verifySubUnsubToken(token);
  if (!id) {
    return page("That unsubscribe link isn't valid.");
  }

  try {
    const supabase = getSupabase();
    const { error } = await supabase
      .from("place_subscriptions")
      .update({ unsubscribed_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
    return page("You're unsubscribed. We won't email you about this address again. You can resubscribe anytime from the app.");
  } catch {
    return page("Something went wrong. Please try again.");
  }
}
