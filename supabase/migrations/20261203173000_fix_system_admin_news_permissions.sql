-- Keep the real system-admin identity distinct from current_app_role().
-- current_app_role() intentionally maps admin to manager for legacy RLS access,
-- so it must not be used to authorize system-admin-only news configuration.

CREATE OR REPLACE FUNCTION public.is_system_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.user_id = auth.uid()
      AND p.role = 'admin'
      AND p.is_active
      AND p.approval_status = 'approved'
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_system_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_system_admin() TO authenticated;

DROP POLICY IF EXISTS daily_information_insert_system_admin ON public.daily_information_settings;
DROP POLICY IF EXISTS daily_information_update_system_admin ON public.daily_information_settings;

CREATE POLICY daily_information_insert_system_admin
ON public.daily_information_settings
FOR INSERT TO authenticated
WITH CHECK (
  public.is_system_admin()
  AND updated_by = (SELECT auth.uid())
);

CREATE POLICY daily_information_update_system_admin
ON public.daily_information_settings
FOR UPDATE TO authenticated
USING (public.is_system_admin())
WITH CHECK (
  public.is_system_admin()
  AND updated_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS daily_information_sources_insert_system_admin ON public.daily_information_sources;
DROP POLICY IF EXISTS daily_information_sources_update_system_admin ON public.daily_information_sources;
DROP POLICY IF EXISTS daily_information_sources_delete_system_admin ON public.daily_information_sources;

CREATE POLICY daily_information_sources_insert_system_admin
ON public.daily_information_sources
FOR INSERT TO authenticated
WITH CHECK (
  public.is_system_admin()
  AND created_by = (SELECT auth.uid())
);

CREATE POLICY daily_information_sources_update_system_admin
ON public.daily_information_sources
FOR UPDATE TO authenticated
USING (public.is_system_admin())
WITH CHECK (public.is_system_admin());

CREATE POLICY daily_information_sources_delete_system_admin
ON public.daily_information_sources
FOR DELETE TO authenticated
USING (public.is_system_admin());
