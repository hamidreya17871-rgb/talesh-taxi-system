import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Apikey, Content-Type, X-Client-Info",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { autoRefreshToken: false, persistSession: false } },
);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = req.headers.get("Authorization")?.replace(/^Bearer\\s+/i, "") ?? "";
  if (!token) return json({ error: "Unauthorized" }, 401);

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Unauthorized" }, 401);

  const { data: caller, error: callerError } = await admin
    .from("profiles")
    .select("role, is_active, approval_status")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (callerError) return json({ error: "Unable to verify account" }, 500);
  if (!caller || !caller.is_active || caller.approval_status !== "approved" ||
      !["driver", "manager", "expert", "admin"].includes(caller.role)) {
    return json({ error: "Forbidden" }, 403);
  }

  const { data: managers, error: managerError } = await admin
    .from("profiles")
    .select("full_name, signature_data_url")
    .eq("role", "manager")
    .eq("is_active", true)
    .eq("approval_status", "approved")
    .order("created_at", { ascending: true })
    .limit(2);

  if (managerError) return json({ error: "Unable to load manager signature" }, 500);
  if (!managers || managers.length !== 1 || !managers[0].signature_data_url) {
    return json({ error: "Manager signature is not configured" }, 409);
  }

  return json({
    full_name: managers[0].full_name,
    signature_data_url: managers[0].signature_data_url,
  });
});
