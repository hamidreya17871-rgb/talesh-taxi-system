-- Avoid the PL/pgSQL special OLD record name as a SQL table alias.
-- The ambiguous OLD.id reference aborted audited updates, including driver-request recycling.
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
    SELECT 1 FROM public.system_activity_audit_archive archived_row
    WHERE archived_row.id = a.id
  );

  RETURN NULL;
END;
$function$;
