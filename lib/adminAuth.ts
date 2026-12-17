import { createClient } from "@supabase/supabase-js";

export function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export function bearerToken(request: Request): string {
  return (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

// Resolve the caller and confirm they're an admin. Admin = their email is in the
// ADMIN_EMAILS env allowlist (the easy bootstrap for the first admin) OR their
// user_settings.is_admin flag is true. Returns null for anyone else.
export async function requireAdmin(
  token: string
): Promise<{ userId: string; email: string } | null> {
  if (!token) return null;
  const admin = serviceClient();
  const { data, error } = await admin.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return null;

  const email = (user.email || "").toLowerCase();
  const allow = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (email && allow.includes(email)) return { userId: user.id, email };

  const { data: s } = await admin
    .from("user_settings")
    .select("is_admin")
    .eq("user_id", user.id)
    .maybeSingle();
  if (s?.is_admin === true) return { userId: user.id, email };

  return null;
}

// Email addresses that should receive admin alerts: the ADMIN_EMAILS allowlist
// plus the email of anyone flagged user_settings.is_admin = true. Resolving the
// latter means alerts work even when ADMIN_EMAILS is empty (the common case
// once the first admin is bootstrapped via the is_admin flag).
export async function adminRecipients(): Promise<string[]> {
  const set = new Set<string>();
  for (const e of (process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    set.add(e);
  }
  try {
    const admin = serviceClient();
    const { data } = await admin.from("user_settings").select("user_id").eq("is_admin", true);
    for (const r of (data ?? []) as { user_id: string }[]) {
      const { data: u } = await admin.auth.admin.getUserById(r.user_id);
      const email = u?.user?.email;
      if (email) set.add(email.toLowerCase());
    }
  } catch {
    /* fall back to the env allowlist only */
  }
  return [...set];
}
