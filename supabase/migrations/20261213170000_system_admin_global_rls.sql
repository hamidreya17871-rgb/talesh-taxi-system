-- Give the approved system administrator full access to every RLS-protected
-- application table and every Storage object. Immutable audit history remains
-- read-only, even for the system administrator.
DO $do$
DECLARE
  r record;
  policy_name text;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND rowsecurity = true
    ORDER BY tablename
  LOOP
    policy_name := 'admin_full_' || substr(md5(r.tablename), 1, 16);

    IF r.tablename IN (
      'archive_document_audit_log',
      'case_history_clear_audit',
      'letter_audit_log',
      'letter_workflow_events',
      'line_violation_report_events',
      'system_activity_audit',
      'system_activity_audit_archive',
      'system_admin_role_transfer_audit'
    ) THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, r.tablename);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_system_admin())',
        policy_name, r.tablename
      );
    ELSE
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, r.tablename);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_system_admin()) WITH CHECK (public.is_system_admin())',
        policy_name, r.tablename
      );
    END IF;
  END LOOP;
END
$do$;

DROP POLICY IF EXISTS system_admin_full_storage_objects ON storage.objects;
CREATE POLICY system_admin_full_storage_objects
ON storage.objects
FOR ALL TO authenticated
USING (public.is_system_admin())
WITH CHECK (public.is_system_admin());
