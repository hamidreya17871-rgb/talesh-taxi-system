-- Keep only the ten newest activity rows in the live audit table.
-- Older rows are copied to a protected archive before being removed from the live table.
CREATE TABLE IF NOT EXISTS public.system_activity_audit_archive
  (LIKE public.system_activity_audit INCLUDING ALL);

ALTER TABLE public.system_activity_audit_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_activity_audit_archive FROM anon, PUBLIC;
GRANT SELECT ON public.system_activity_audit_archive TO authenticated;

DROP POLICY IF EXISTS system_activity_audit_archive_admin_read
  ON public.system_activity_audit_archive;
CREATE POLICY system_activity_audit_archive_admin_read
  ON public.system_activity_audit_archive
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'admin'
        AND p.is_active = true
        AND p.approval_status = 'approved'
    )
  );

CREATE INDEX IF NOT EXISTS system_activity_audit_archive_occurred_at_idx
  ON public.system_activity_audit_archive (occurred_at DESC, id DESC);

-- Move all existing rows except the newest ten. The explicit conflict guard
-- makes this migration safe to retry without duplicating archived records.
INSERT INTO public.system_activity_audit_archive (
  id, table_name, record_id, operation, actor_id,
  actor_name_snapshot, actor_role_snapshot, old_data, new_data, occurred_at
)
SELECT
  id, table_name, record_id, operation, actor_id,
  actor_name_snapshot, actor_role_snapshot, old_data, new_data, occurred_at
FROM public.system_activity_audit
WHERE id NOT IN (
  SELECT id
  FROM public.system_activity_audit
  ORDER BY occurred_at DESC, id DESC
  LIMIT 10
)
ON CONFLICT (id) DO NOTHING;

DELETE FROM public.system_activity_audit a
WHERE EXISTS (
  SELECT 1 FROM public.system_activity_audit_archive old
  WHERE old.id = a.id
);

CREATE OR REPLACE FUNCTION private.archive_old_system_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.system_activity_audit_archive (
    id, table_name, record_id, operation, actor_id,
    actor_name_snapshot, actor_role_snapshot, old_data, new_data, occurred_at
  )
  SELECT
    a.id, a.table_name, a.record_id, a.operation, a.actor_id,
    a.actor_name_snapshot, a.actor_role_snapshot, a.old_data, a.new_data, a.occurred_at
  FROM public.system_activity_audit a
  WHERE a.id NOT IN (
    SELECT recent.id
    FROM public.system_activity_audit recent
    ORDER BY recent.occurred_at DESC, recent.id DESC
    LIMIT 10
  )
  ON CONFLICT (id) DO NOTHING;

  DELETE FROM public.system_activity_audit a
  WHERE EXISTS (
    SELECT 1 FROM public.system_activity_audit_archive old
    WHERE old.id = a.id
  );

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.archive_old_system_activity() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS system_activity_audit_archive_retention
  ON public.system_activity_audit;
CREATE TRIGGER system_activity_audit_archive_retention
  AFTER INSERT ON public.system_activity_audit
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.archive_old_system_activity();
