-- Independent, immutable binary copies for files attached to finalized records.
-- Source objects are never moved or deleted.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('record-archive-files', 'record-archive-files', false, 41943040)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 41943040;

CREATE TABLE IF NOT EXISTS public.record_archive_file_copies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id bigint NOT NULL REFERENCES public.record_archive_snapshots(id) ON DELETE RESTRICT,
  source_bucket_id text NOT NULL,
  source_path text NOT NULL,
  archive_bucket_id text NOT NULL DEFAULT 'record-archive-files',
  archive_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text,
  file_size bigint,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','completed','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  locked_at timestamptz,
  copied_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (snapshot_id, source_bucket_id, source_path),
  UNIQUE (archive_bucket_id, archive_path)
);

CREATE INDEX IF NOT EXISTS record_archive_file_copies_pending_idx
  ON public.record_archive_file_copies(status, created_at)
  WHERE status IN ('pending','processing');
CREATE INDEX IF NOT EXISTS record_archive_file_copies_snapshot_idx
  ON public.record_archive_file_copies(snapshot_id, created_at);

ALTER TABLE public.record_archive_file_copies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.record_archive_file_copies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.record_archive_file_copies TO authenticated;
DROP POLICY IF EXISTS managers_read_record_archive_file_copies ON public.record_archive_file_copies;
CREATE POLICY managers_read_record_archive_file_copies
  ON public.record_archive_file_copies FOR SELECT TO authenticated
  USING (public.current_app_role() IN ('manager','admin'));

DROP POLICY IF EXISTS managers_read_record_archive_storage ON storage.objects;
CREATE POLICY managers_read_record_archive_storage
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'record-archive-files'
    AND public.current_app_role() IN ('manager','admin')
  );

CREATE OR REPLACE FUNCTION private.enqueue_record_archive_file_copies(p_snapshot_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_snapshot public.record_archive_snapshots%ROWTYPE;
BEGIN
  SELECT * INTO v_snapshot
  FROM public.record_archive_snapshots
  WHERE id = p_snapshot_id;
  IF NOT FOUND THEN RETURN; END IF;

  IF v_snapshot.source_table = 'letters' THEN
    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'archive-documents', a.storage_path,
      v_snapshot.id::text || '/' || md5('archive-documents:' || a.storage_path) || '/' || COALESCE(NULLIF(regexp_replace(a.storage_path, '^.*/', ''), ''), 'file'),
      a.file_name, a.mime_type, a.file_size
    FROM public.letter_attachments a
    WHERE a.letter_id::text = v_snapshot.source_record_id
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;

    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'archive-documents', f.source_path,
      v_snapshot.id::text || '/' || md5('archive-documents:' || f.source_path) || '/' || COALESCE(NULLIF(regexp_replace(f.source_path, '^.*/', ''), ''), 'file'),
      COALESCE(NULLIF(regexp_replace(f.source_path, '^.*/', ''), ''), 'پیوست نامه'), 'application/octet-stream', NULL
    FROM (
      SELECT NULLIF(v_snapshot.record_snapshot ->> 'attachment_path','') AS source_path
      UNION ALL
      SELECT NULLIF(v_snapshot.record_snapshot ->> 'delivery_receipt_path','')
    ) f
    WHERE f.source_path IS NOT NULL
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;

  ELSIF v_snapshot.source_table = 'licenses' THEN
    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'driver-licenses', l.file_path,
      v_snapshot.id::text || '/' || md5('driver-licenses:' || l.file_path) || '/' || COALESCE(NULLIF(regexp_replace(l.file_path, '^.*/', ''), ''), 'license-file'),
      COALESCE(NULLIF(regexp_replace(l.file_path, '^.*/', ''), ''), 'اسکن پروانه'), 'application/octet-stream', NULL
    FROM public.licenses l
    WHERE l.id::text = v_snapshot.source_record_id AND NULLIF(l.file_path,'') IS NOT NULL
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;

  ELSIF v_snapshot.source_table = 'line_violation_reports' THEN
    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'disciplinary-case-documents', d.file_path,
      v_snapshot.id::text || '/' || md5('disciplinary-case-documents:' || d.file_path) || '/' || COALESCE(NULLIF(regexp_replace(d.file_path, '^.*/', ''), ''), 'case-file'),
      d.file_name, d.mime_type, d.file_size
    FROM public.line_violation_report_documents d
    WHERE d.report_id::text = v_snapshot.source_record_id
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;

    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'line-report-evidence', e.file_path,
      v_snapshot.id::text || '/' || md5('line-report-evidence:' || e.file_path) || '/' || COALESCE(NULLIF(regexp_replace(e.file_path, '^.*/', ''), ''), 'evidence'),
      e.file_name, e.mime_type, e.file_size
    FROM public.line_violation_report_evidence e
    WHERE e.report_id::text = v_snapshot.source_record_id
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;

  ELSIF v_snapshot.source_table = 'archive_documents' THEN
    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'archive-documents', d.source_path,
      v_snapshot.id::text || '/' || md5('archive-documents:' || d.source_path) || '/' || COALESCE(NULLIF(regexp_replace(d.source_path, '^.*/', ''), ''), 'archive-document'),
      COALESCE(NULLIF(v_snapshot.record_snapshot ->> 'file_name',''), NULLIF(regexp_replace(d.source_path, '^.*/', ''), ''), 'سند بایگانی'),
      COALESCE(NULLIF(v_snapshot.record_snapshot ->> 'mime_type',''), 'application/octet-stream'),
      NULL
    FROM (SELECT NULLIF(v_snapshot.record_snapshot ->> 'file_path','') AS source_path) d
    WHERE d.source_path IS NOT NULL
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;

  ELSIF v_snapshot.source_table = 'driver_requests' THEN
    INSERT INTO public.record_archive_file_copies
      (snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size)
    SELECT v_snapshot.id, 'driver-request-files', a.storage_path,
      v_snapshot.id::text || '/' || md5('driver-request-files:' || a.storage_path) || '/' || COALESCE(NULLIF(regexp_replace(a.storage_path, '^.*/', ''), ''), 'request-file'),
      a.file_name, a.mime_type, a.file_size
    FROM public.driver_request_attachments a
    WHERE a.request_id::text = v_snapshot.source_record_id
    ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.enqueue_record_archive_file_copies(bigint) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.enqueue_record_archive_snapshot_files()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM private.enqueue_record_archive_file_copies(NEW.id);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.enqueue_record_archive_snapshot_files() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enqueue_record_archive_snapshot_files ON public.record_archive_snapshots;
CREATE TRIGGER enqueue_record_archive_snapshot_files
AFTER INSERT ON public.record_archive_snapshots
FOR EACH ROW EXECUTE FUNCTION private.enqueue_record_archive_snapshot_files();

-- Queue independent copies for snapshots created by the earlier migration.
SELECT private.enqueue_record_archive_file_copies(id)
FROM public.record_archive_snapshots;


-- Invoke the worker automatically every minute; Vault keeps the shared secret encrypted.
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $vault$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'record_archive_project_url') THEN
    PERFORM vault.create_secret('https://xrhzsafezpwdztjytkob.supabase.co', 'record_archive_project_url', 'URL for the internal record archive worker');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'record_archive_worker_secret') THEN
    PERFORM vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'record_archive_worker_secret', 'Private shared secret for the scheduled record archive worker');
  END IF;
END;
$vault$;

CREATE OR REPLACE FUNCTION public.verify_record_archive_worker_secret(p_secret text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p_secret IS NOT NULL AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'record_archive_worker_secret'
      AND decrypted_secret = p_secret
  );
$function$;
REVOKE ALL ON FUNCTION public.verify_record_archive_worker_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_record_archive_worker_secret(text) TO service_role;

DO $cron$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'record-archive-file-copy-worker';
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;
  PERFORM cron.schedule(
    'record-archive-file-copy-worker',
    '* * * * *',
    $command$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'record_archive_project_url')
          || '/functions/v1/archive-record-files',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-archive-worker-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'record_archive_worker_secret')
        ),
        body := jsonb_build_object('source', 'scheduled-worker'),
        timeout_milliseconds := 60000
      );
    $command$
  );
END;
$cron$;


-- Organization circulars are finalized when the system administrator publishes them.
CREATE OR REPLACE FUNCTION private.archive_organization_circular()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.record_archive_snapshots (
    source_table, source_record_id, snapshot_version, final_status,
    record_snapshot, related_files_snapshot, archived_by
  ) VALUES (
    'organization_circulars',
    NEW.id::text,
    1,
    'ثبت‌شده',
    to_jsonb(NEW),
    jsonb_build_array(jsonb_build_object(
      'bucket_id', 'organization-circulars',
      'storage_path', NEW.file_path,
      'file_name', NEW.file_name,
      'mime_type', NULL,
      'file_size', NULL
    )),
    NEW.uploaded_by
  )
  ON CONFLICT (source_table, source_record_id, snapshot_version) DO NOTHING;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.archive_organization_circular() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS archive_organization_circular_after_insert ON public.organization_circulars;
CREATE TRIGGER archive_organization_circular_after_insert
AFTER INSERT ON public.organization_circulars
FOR EACH ROW EXECUTE FUNCTION private.archive_organization_circular();

CREATE OR REPLACE FUNCTION private.enqueue_circular_archive_file_copy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_circular_id uuid;
BEGIN
  IF NEW.source_table <> 'organization_circulars' THEN RETURN NEW; END IF;
  v_circular_id := (NEW.source_record_id)::uuid;
  INSERT INTO public.record_archive_file_copies (
    snapshot_id, source_bucket_id, source_path, archive_path, file_name, mime_type, file_size
  )
  SELECT NEW.id, 'organization-circulars', c.file_path,
    NEW.id::text || '/' || md5('organization-circulars:' || c.file_path) || '/' || COALESCE(NULLIF(regexp_replace(c.file_path, '^.*/', ''), ''), 'circular-file'),
    c.file_name, 'application/octet-stream', NULL
  FROM public.organization_circulars c
  WHERE c.id = v_circular_id
  ON CONFLICT (snapshot_id, source_bucket_id, source_path) DO NOTHING;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.enqueue_circular_archive_file_copy() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enqueue_circular_archive_file_copy ON public.record_archive_snapshots;
CREATE TRIGGER enqueue_circular_archive_file_copy
AFTER INSERT ON public.record_archive_snapshots
FOR EACH ROW EXECUTE FUNCTION private.enqueue_circular_archive_file_copy();

-- Backfill circulars created before the archive migration.
INSERT INTO public.record_archive_snapshots (
  source_table, source_record_id, snapshot_version, final_status,
  record_snapshot, related_files_snapshot, archived_by
)
SELECT
  'organization_circulars', c.id::text, 1, 'ثبت‌شده', to_jsonb(c),
  jsonb_build_array(jsonb_build_object(
    'bucket_id', 'organization-circulars',
    'storage_path', c.file_path,
    'file_name', c.file_name,
    'mime_type', NULL,
    'file_size', NULL
  )),
  c.uploaded_by
FROM public.organization_circulars c
ON CONFLICT (source_table, source_record_id, snapshot_version) DO NOTHING;
