-- Allow saving ordinary websites as news sources, optionally with an RSS/Atom feed.
-- Website entries always require a direct HTTPS page URL; a feed URL is optional.
ALTER TABLE public.daily_information_sources
  DROP CONSTRAINT IF EXISTS daily_information_sources_platform_check;
ALTER TABLE public.daily_information_sources
  ADD CONSTRAINT daily_information_sources_platform_check
  CHECK (platform IN ('rss', 'eitaa', 'soroush', 'website'));

ALTER TABLE public.daily_information_sources
  DROP CONSTRAINT IF EXISTS daily_information_sources_platform_target_check;
ALTER TABLE public.daily_information_sources
  ADD CONSTRAINT daily_information_sources_platform_target_check
  CHECK (
    (platform = 'eitaa' AND channel_url IS NOT NULL)
    OR (platform IN ('rss', 'soroush') AND feed_url IS NOT NULL)
    OR (platform = 'website' AND channel_url IS NOT NULL)
  );
