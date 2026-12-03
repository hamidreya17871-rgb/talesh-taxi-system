-- Ensure the dashboard news configuration tables exist before their policies are used.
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

CREATE INDEX IF NOT EXISTS daily_information_sources_enabled_created_idx
  ON public.daily_information_sources (is_enabled, created_at DESC);

ALTER TABLE public.daily_information_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_information_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.daily_information_sources FROM anon, PUBLIC;
REVOKE ALL ON public.daily_information_settings FROM anon, PUBLIC;
GRANT SELECT ON public.daily_information_sources TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.daily_information_sources TO authenticated;
GRANT SELECT ON public.daily_information_settings TO authenticated;
GRANT INSERT, UPDATE ON public.daily_information_settings TO authenticated;

DROP POLICY IF EXISTS daily_information_sources_read_approved ON public.daily_information_sources;
CREATE POLICY daily_information_sources_read_approved
  ON public.daily_information_sources FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.is_active AND p.approval_status = 'approved'
  ));

DROP POLICY IF EXISTS daily_information_sources_insert_system_admin ON public.daily_information_sources;
CREATE POLICY daily_information_sources_insert_system_admin
  ON public.daily_information_sources FOR INSERT TO authenticated
  WITH CHECK (public.is_system_admin() AND created_by = auth.uid());

DROP POLICY IF EXISTS daily_information_sources_update_system_admin ON public.daily_information_sources;
CREATE POLICY daily_information_sources_update_system_admin
  ON public.daily_information_sources FOR UPDATE TO authenticated
  USING (public.is_system_admin())
  WITH CHECK (public.is_system_admin());

DROP POLICY IF EXISTS daily_information_sources_delete_system_admin ON public.daily_information_sources;
CREATE POLICY daily_information_sources_delete_system_admin
  ON public.daily_information_sources FOR DELETE TO authenticated
  USING (public.is_system_admin());

DROP POLICY IF EXISTS daily_information_settings_read_approved ON public.daily_information_settings;
CREATE POLICY daily_information_settings_read_approved
  ON public.daily_information_settings FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.is_active AND p.approval_status = 'approved'
  ));

DROP POLICY IF EXISTS daily_information_insert_system_admin ON public.daily_information_settings;
CREATE POLICY daily_information_insert_system_admin
  ON public.daily_information_settings FOR INSERT TO authenticated
  WITH CHECK (public.is_system_admin() AND updated_by = auth.uid());

DROP POLICY IF EXISTS daily_information_update_system_admin ON public.daily_information_settings;
CREATE POLICY daily_information_update_system_admin
  ON public.daily_information_settings FOR UPDATE TO authenticated
  USING (public.is_system_admin())
  WITH CHECK (public.is_system_admin() AND updated_by = auth.uid());
