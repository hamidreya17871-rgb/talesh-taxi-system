-- Per-driver delivery of signed outgoing letters and manager-selected news source.
-- This migration adds metadata to the existing driver_messages table; it does not
-- rewrite or delete existing messages, drivers, letters, vehicles, or licences.

ALTER TABLE public.driver_messages
  ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'message',
  ADD COLUMN IF NOT EXISTS letter_id uuid REFERENCES public.letters(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS letter_no bigint,
  ADD COLUMN IF NOT EXISTS letter_subject text,
  ADD COLUMN IF NOT EXISTS letter_date date,
  ADD COLUMN IF NOT EXISTS letter_body text,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.driver_messages'::regclass
      AND conname = 'driver_messages_message_type_check'
  ) THEN
    ALTER TABLE public.driver_messages
      ADD CONSTRAINT driver_messages_message_type_check
      CHECK (message_type IN ('message', 'official_letter'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.driver_messages'::regclass
      AND conname = 'driver_messages_official_letter_snapshot_check'
  ) THEN
    ALTER TABLE public.driver_messages
      ADD CONSTRAINT driver_messages_official_letter_snapshot_check
      CHECK (
        (message_type = 'message' AND letter_id IS NULL AND letter_no IS NULL
          AND letter_subject IS NULL AND letter_date IS NULL AND letter_body IS NULL
          AND attachments = '[]'::jsonb)
        OR
        (message_type = 'official_letter' AND recipient_driver_id IS NOT NULL
          AND letter_no IS NOT NULL AND NULLIF(btrim(letter_subject), '') IS NOT NULL
          AND NULLIF(btrim(letter_body), '') IS NOT NULL
          AND jsonb_typeof(attachments) = 'array')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS driver_messages_official_letter_idx
  ON public.driver_messages (recipient_driver_id, created_at DESC)
  WHERE message_type = 'official_letter';

CREATE UNIQUE INDEX IF NOT EXISTS driver_messages_one_delivery_per_letter_idx
  ON public.driver_messages (letter_id, recipient_driver_id)
  WHERE message_type = 'official_letter';

CREATE OR REPLACE FUNCTION public.prepare_official_driver_letter()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_letter public.letters%ROWTYPE;
  v_attachments jsonb;
BEGIN
  IF NEW.message_type <> 'official_letter' THEN
    RETURN NEW;
  END IF;

  IF NEW.recipient_driver_id IS NULL OR NEW.letter_id IS NULL THEN
    RAISE EXCEPTION 'نامه رسمی باید به یک راننده مشخص و یک نامه ثبت‌شده متصل باشد';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND (
        p.role IN ('manager', 'admin')
        OR (p.role = 'expert' AND p.is_secretariat_expert = true)
      )
      AND COALESCE(p.is_disciplinary_committee, false) = false
  ) THEN
    RAISE EXCEPTION 'فقط مدیر یا کارشناس مجاز دبیرخانه می‌تواند نامه رسمی ارسال کند';
  END IF;

  SELECT * INTO v_letter
  FROM public.letters l
  WHERE l.id = NEW.letter_id;

  IF NOT FOUND
    OR v_letter.direction <> 'outgoing'
    OR v_letter.status <> 'صادر شده'
    OR v_letter.manager_signed_at IS NULL
    OR v_letter.sent_at IS NULL
  THEN
    RAISE EXCEPTION 'فقط نامه خروجی تأییدشده و صادرشده قابل ارسال اختصاصی به راننده است';
  END IF;

  SELECT COALESCE(
    jsonb_agg(jsonb_build_object(
      'path', a.storage_path,
      'name', a.file_name,
      'mime_type', a.mime_type,
      'size', a.file_size
    ) ORDER BY a.created_at, a.id),
    '[]'::jsonb
  )
  INTO v_attachments
  FROM public.letter_attachments a
  WHERE a.letter_id = v_letter.id;

  IF v_letter.attachment_path IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.letter_attachments a
      WHERE a.letter_id = v_letter.id AND a.storage_path = v_letter.attachment_path
    )
  THEN
    v_attachments := jsonb_build_array(jsonb_build_object(
      'path', v_letter.attachment_path,
      'name', regexp_replace(v_letter.attachment_path, '^.*/', ''),
      'mime_type', 'application/octet-stream',
      'size', 0
    )) || v_attachments;
  END IF;

  NEW.letter_no := v_letter.letter_no;
  NEW.letter_subject := v_letter.subject;
  NEW.letter_date := v_letter.letter_date;
  NEW.letter_body := v_letter.body;
  NEW.attachments := v_attachments;
  NEW.body := left('نامه اداری شماره ' || v_letter.letter_no::text || ' - ' || v_letter.subject, 2000);
  NEW.sender_id := (SELECT auth.uid());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prepare_official_driver_letter ON public.driver_messages;
CREATE TRIGGER prepare_official_driver_letter
BEFORE INSERT ON public.driver_messages
FOR EACH ROW
EXECUTE FUNCTION public.prepare_official_driver_letter();

REVOKE EXECUTE ON FUNCTION public.prepare_official_driver_letter() FROM PUBLIC, anon, authenticated;

-- Give the system administrator the same read/send capability for official dispatches.
DROP POLICY IF EXISTS admin_select_driver_messages ON public.driver_messages;
CREATE POLICY admin_select_driver_messages ON public.driver_messages
  FOR SELECT TO authenticated
  USING (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS admin_insert_driver_messages ON public.driver_messages;
CREATE POLICY admin_insert_driver_messages ON public.driver_messages
  FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() = 'admin' AND sender_id = (SELECT auth.uid()));

-- Existing generic message behavior is preserved. The trigger validates and snapshots
-- only rows explicitly marked as official_letter.
DROP POLICY IF EXISTS driver_read_delivered_letter_attachments ON storage.objects;
CREATE POLICY driver_read_delivered_letter_attachments
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'archive-documents'
  AND EXISTS (
    SELECT 1
    FROM public.driver_messages dm
    WHERE dm.message_type = 'official_letter'
      AND dm.recipient_driver_id = public.current_driver_id()
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(dm.attachments) AS attachment
        WHERE attachment->>'path' = name
      )
  )
);

CREATE TABLE IF NOT EXISTS public.daily_information_settings (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  news_provider text NOT NULL DEFAULT 'irna'
    CHECK (news_provider IN ('irna', 'isna', 'mehr')),
  updated_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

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
