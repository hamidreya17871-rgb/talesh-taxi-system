-- Core tables must exist before the admin-only policies below are installed.
CREATE TABLE IF NOT EXISTS public.daily_information_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  platform text NOT NULL CHECK (platform IN ('rss', 'eitaa', 'soroush')),
  feed_url text,
  channel_url text,
  is_enabled boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_information_sources_platform_address_check CHECK (
    (platform = 'eitaa' AND channel_url IS NOT NULL)
    OR (platform IN ('rss', 'soroush') AND feed_url IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.daily_information_settings (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  news_provider text NOT NULL DEFAULT 'irna' CHECK (news_provider IN ('irna', 'isna', 'mehr')),
  news_source_id uuid REFERENCES public.daily_information_sources(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.daily_information_settings (id, news_provider)
VALUES ('default', 'irna')
ON CONFLICT (id) DO NOTHING;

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
