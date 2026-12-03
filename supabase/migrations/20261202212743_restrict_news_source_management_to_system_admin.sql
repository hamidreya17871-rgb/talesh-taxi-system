-- Only the single system administrator (profiles.role = 'admin') may manage
-- news sources/channels and daily information settings. Organization managers
-- retain their existing read permissions but cannot mutate configuration.

DROP POLICY IF EXISTS daily_information_manage_admin ON public.daily_information_settings;
DROP POLICY IF EXISTS daily_information_update_admin ON public.daily_information_settings;

CREATE POLICY daily_information_insert_system_admin
ON public.daily_information_settings
FOR INSERT TO authenticated
WITH CHECK (
  public.current_app_role() = 'admin'
  AND updated_by = (SELECT auth.uid())
);

CREATE POLICY daily_information_update_system_admin
ON public.daily_information_settings
FOR UPDATE TO authenticated
USING (public.current_app_role() = 'admin')
WITH CHECK (
  public.current_app_role() = 'admin'
  AND updated_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS daily_information_sources_delete_manager ON public.daily_information_sources;
DROP POLICY IF EXISTS daily_information_sources_insert_manager ON public.daily_information_sources;
DROP POLICY IF EXISTS daily_information_sources_update_manager ON public.daily_information_sources;

CREATE POLICY daily_information_sources_insert_system_admin
ON public.daily_information_sources
FOR INSERT TO authenticated
WITH CHECK (
  public.current_app_role() = 'admin'
  AND created_by = (SELECT auth.uid())
);

CREATE POLICY daily_information_sources_update_system_admin
ON public.daily_information_sources
FOR UPDATE TO authenticated
USING (public.current_app_role() = 'admin')
WITH CHECK (public.current_app_role() = 'admin');

CREATE POLICY daily_information_sources_delete_system_admin
ON public.daily_information_sources
FOR DELETE TO authenticated
USING (public.current_app_role() = 'admin');
