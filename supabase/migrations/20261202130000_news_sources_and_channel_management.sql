-- Manager-managed news feeds for the daily information panel.
-- Existing settings and business data are preserved; this only adds source metadata.
CREATE TABLE IF NOT EXISTS public.daily_information_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  platform text NOT NULL CHECK (platform IN ('rss', 'eitaa', 'soroush')),
  feed_url text,
  channel_url text,
  is_enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_information_sources_url_scheme_check
    CHECK (
      (feed_url IS NULL OR feed_url ~ '^https://')
      AND (channel_url IS NULL OR channel_url ~ '^https://')
    ),
  CONSTRAINT daily_information_sources_platform_target_check
    CHECK (
      (platform = 'eitaa' AND channel_url IS NOT NULL)
      OR (platform IN ('rss', 'soroush') AND feed_url IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS daily_information_sources_enabled_idx
  ON public.daily_information_sources (is_enabled, created_at DESC);

ALTER TABLE public.daily_information_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_information_sources FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_information_sources TO authenticated;

DROP POLICY IF EXISTS daily_information_sources_read_enabled ON public.daily_information_sources;
CREATE POLICY daily_information_sources_read_enabled
ON public.daily_information_sources FOR SELECT TO authenticated
USING (
  is_enabled
  OR public.current_app_role() IN ('manager', 'admin')
);

DROP POLICY IF EXISTS daily_information_sources_insert_manager ON public.daily_information_sources;
CREATE POLICY daily_information_sources_insert_manager
ON public.daily_information_sources FOR INSERT TO authenticated
WITH CHECK (
  public.current_app_role() IN ('manager', 'admin')
  AND created_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS daily_information_sources_update_manager ON public.daily_information_sources;
CREATE POLICY daily_information_sources_update_manager
ON public.daily_information_sources FOR UPDATE TO authenticated
USING (public.current_app_role() IN ('manager', 'admin'))
WITH CHECK (public.current_app_role() IN ('manager', 'admin'));

DROP POLICY IF EXISTS daily_information_sources_delete_manager ON public.daily_information_sources;
CREATE POLICY daily_information_sources_delete_manager
ON public.daily_information_sources FOR DELETE TO authenticated
USING (public.current_app_role() IN ('manager', 'admin'));

-- Ensure the settings table exists even when an older production database has not
-- yet received the earlier daily-information migration.
CREATE TABLE IF NOT EXISTS public.daily_information_settings (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  news_provider text NOT NULL DEFAULT 'irna'
    CHECK (news_provider IN ('irna', 'isna', 'mehr')),
  updated_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.daily_information_settings
  ADD COLUMN IF NOT EXISTS news_source_id uuid
  REFERENCES public.daily_information_sources(id) ON DELETE SET NULL;

ALTER TABLE public.daily_information_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_information_settings FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.daily_information_settings TO authenticated;

DROP POLICY IF EXISTS daily_information_read_authenticated ON public.daily_information_settings;
CREATE POLICY daily_information_read_authenticated
ON public.daily_information_settings FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS daily_information_manage_admin ON public.daily_information_settings;
CREATE POLICY daily_information_manage_admin
ON public.daily_information_settings FOR INSERT TO authenticated
WITH CHECK (
  public.current_app_role() IN ('manager', 'admin')
  AND updated_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS daily_information_update_admin ON public.daily_information_settings;
CREATE POLICY daily_information_update_admin
ON public.daily_information_settings FOR UPDATE TO authenticated
USING (public.current_app_role() IN ('manager', 'admin'))
WITH CHECK (
  public.current_app_role() IN ('manager', 'admin')
  AND updated_by = (SELECT auth.uid())
);

INSERT INTO public.daily_information_settings (id, news_provider)
VALUES ('default', 'irna')
ON CONFLICT (id) DO NOTHING;
