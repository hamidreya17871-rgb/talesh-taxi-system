import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authorization = req.headers.get("Authorization") ?? "";
  const internalSecret = req.headers.get("x-archive-worker-secret") ?? "";
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Server configuration unavailable" }, 500);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Scheduled calls are authenticated with a high-entropy secret stored in Vault.
  // Interactive calls must present a valid user session with an active manager/admin profile.
  let isAuthorizedWorker = false;
  if (internalSecret) {
    const { data, error } = await admin.rpc("verify_record_archive_worker_secret", { p_secret: internalSecret });
    if (error) return json({ error: "Unable to verify worker credentials" }, 500);
    isAuthorizedWorker = data === true;
  }

  if (!isAuthorizedWorker) {
    if (!authorization.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return json({ error: "Unauthorized" }, 401);

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role,is_active,approval_status")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (profileError) return json({ error: "Unable to verify access" }, 500);
    if (!profile || !["manager", "admin"].includes(profile.role) || !profile.is_active || profile.approval_status !== "approved") {
      return json({ error: "Forbidden" }, 403);
    }
  }

  const staleBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await admin.from("record_archive_file_copies")
    .update({ status: "pending", locked_at: null, last_error: "بازیابی خودکار کار نیمه‌تمام" })
    .eq("status", "processing").lt("locked_at", staleBefore).lt("attempts", 5);
  await admin.from("record_archive_file_copies")
    .update({ status: "failed", locked_at: null, last_error: "تعداد تلاش‌های مجاز به پایان رسید" })
    .eq("status", "processing").lt("locked_at", staleBefore).gte("attempts", 5);

  const { data: pending, error: pendingError } = await admin
    .from("record_archive_file_copies")
    .select("id,source_bucket_id,source_path,archive_bucket_id,archive_path,attempts")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(25);
  if (pendingError) return json({ error: "Unable to read archive queue" }, 500);

  let copied = 0;
  let failed = 0;
  let skipped = 0;
  for (const job of pending ?? []) {
    const nextAttempt = job.attempts + 1;
    const { data: claimed, error: claimError } = await admin
      .from("record_archive_file_copies")
      .update({ status: "processing", attempts: nextAttempt, locked_at: new Date().toISOString(), last_error: null })
      .eq("id", job.id).eq("status", "pending")
      .select("id,source_bucket_id,source_path,archive_bucket_id,archive_path")
      .maybeSingle();
    if (claimError || !claimed) { skipped++; continue; }

    const folder = claimed.archive_path.slice(0, claimed.archive_path.lastIndexOf("/"));
    const filename = claimed.archive_path.slice(claimed.archive_path.lastIndexOf("/") + 1);
    const destination = admin.storage.from(claimed.archive_bucket_id);
    const { data: existingFiles } = await destination.list(folder, { search: filename, limit: 10 });
    let copyError: { message: string } | null = null;
    if (!(existingFiles ?? []).some((file) => file.name === filename)) {
      const result = await admin.storage.from(claimed.source_bucket_id)
        .copy(claimed.source_path, claimed.archive_path, { destinationBucket: claimed.archive_bucket_id });
      copyError = result.error;
    }
    const { data: verifiedFiles, error: verifyError } = await destination.list(folder, { search: filename, limit: 10 });
    const copyVerified = !verifyError && (verifiedFiles ?? []).some((file) => file.name === filename);

    if (copyError || !copyVerified) {
      const terminal = nextAttempt >= 5;
      await admin.from("record_archive_file_copies").update({
        status: terminal ? "failed" : "pending",
        locked_at: null,
        last_error: (copyError?.message ?? verifyError?.message ?? "نسخه مقصد پس از کپی تأیید نشد").slice(0, 500),
      }).eq("id", claimed.id);
      failed++;
      continue;
    }

    const { error: updateError } = await admin.from("record_archive_file_copies").update({
      status: "completed",
      locked_at: null,
      copied_at: new Date().toISOString(),
      last_error: null,
    }).eq("id", claimed.id);
    if (updateError) {
      // The copy is idempotent at the deterministic destination path. A later run
      // can safely retry the same job without touching the original object.
      failed++;
    } else {
      copied++;
    }
  }

  return json({ copied, failed, skipped, examined: pending?.length ?? 0 });
});
