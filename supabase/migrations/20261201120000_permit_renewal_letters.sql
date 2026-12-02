/*
  Taxi permit renewal letters.
  Additive only. Do not apply to production until a current verified backup exists.
  Expert review is separate from the manager's final signature. Signing dispatches
  the immutable signed letter directly to the addressed driver's account.
*/
CREATE TABLE IF NOT EXISTS public.permit_renewal_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permit_id uuid NOT NULL REFERENCES public.licenses(id) ON DELETE RESTRICT,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE RESTRICT,
  letter_number text,
  renewed_permit_number text NOT NULL CHECK (char_length(btrim(renewed_permit_number)) BETWEEN 1 AND 80),
  renewed_expires_on date NOT NULL,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 300),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 10 AND 12000),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_manager', 'sent')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  expert_reviewed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  expert_reviewed_at timestamptz,
  manager_signed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  manager_signed_name text,
  manager_signed_at timestamptz,
  manager_signature_data_url text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT permit_renewal_manager_sign_fields_check CHECK (
    (status <> 'sent') OR (
      expert_reviewed_by IS NOT NULL AND expert_reviewed_at IS NOT NULL
      AND manager_signed_by IS NOT NULL AND manager_signed_name IS NOT NULL AND manager_signed_at IS NOT NULL
      AND manager_signature_data_url IS NOT NULL AND sent_at IS NOT NULL
    )
  )
);
 
ALTER TABLE public.permit_renewal_letters
  ADD COLUMN IF NOT EXISTS previous_permit_number text,
  ADD COLUMN IF NOT EXISTS previous_expires_on date;

UPDATE public.permit_renewal_letters r
SET previous_permit_number = l.number,
    previous_expires_on = l.expires_on
FROM public.licenses l
WHERE l.id = r.permit_id
  AND (r.previous_permit_number IS NULL OR r.previous_expires_on IS NULL);

CREATE UNIQUE INDEX IF NOT EXISTS permit_renewal_active_permit_uidx
  ON public.permit_renewal_letters (permit_id)
  WHERE status IN ('draft','pending_manager');

CREATE UNIQUE INDEX IF NOT EXISTS permit_renewal_number_uidx
  ON public.permit_renewal_letters (btrim(renewed_permit_number));

CREATE INDEX IF NOT EXISTS permit_renewal_driver_sent_idx
  ON public.permit_renewal_letters (driver_id, sent_at DESC)
  WHERE status = 'sent';
CREATE INDEX IF NOT EXISTS permit_renewal_staff_queue_idx
  ON public.permit_renewal_letters (status, created_at DESC);

ALTER TABLE public.permit_renewal_letters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.permit_renewal_letters FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.permit_renewal_letters TO authenticated;

CREATE POLICY permit_renewal_staff_read ON public.permit_renewal_letters
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active
          AND p.approval_status = 'approved'
          AND COALESCE(p.is_disciplinary_committee, false) = false
      )
    )
  );

CREATE POLICY permit_renewal_driver_read ON public.permit_renewal_letters
  FOR SELECT TO authenticated
  USING (
    status = 'sent'
    AND driver_id = public.current_driver_id()
  );

CREATE POLICY permit_renewal_expert_insert ON public.permit_renewal_letters
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'draft'
    AND created_by = (SELECT auth.uid())
    AND expert_reviewed_by IS NULL AND expert_reviewed_at IS NULL
    AND manager_signed_by IS NULL AND manager_signed_at IS NULL
    AND manager_signature_data_url IS NULL AND sent_at IS NULL
    AND public.current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_license_expert = true
        AND COALESCE(p.is_disciplinary_committee, false) = false
    )
    AND EXISTS (
      SELECT 1 FROM public.licenses l
      WHERE l.id = permit_renewal_letters.permit_id
        AND l.driver_id = permit_renewal_letters.driver_id
        AND l.permit_status IN ('approved','legacy')
        AND l.expires_on <= (now() AT TIME ZONE 'Asia/Tehran')::date
    )
  );

CREATE POLICY permit_renewal_expert_update ON public.permit_renewal_letters
  FOR UPDATE TO authenticated
  USING (
    status = 'draft' AND created_by = (SELECT auth.uid())
    AND public.current_app_role() = 'expert'
  )
  WITH CHECK (
    status IN ('draft','pending_manager')
    AND created_by = (SELECT auth.uid())
    AND public.current_app_role() = 'expert'
  );

CREATE POLICY permit_renewal_manager_sign ON public.permit_renewal_letters
  FOR UPDATE TO authenticated
  USING (
    status = 'pending_manager'
    AND public.current_app_role() = 'manager'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'manager' AND p.is_active
        AND p.approval_status = 'approved'
    )
  )
  WITH CHECK (
    status = 'sent'
    AND manager_signed_by = (SELECT auth.uid())
    AND manager_signed_at IS NOT NULL
    AND manager_signed_name IS NOT NULL
    AND manager_signature_data_url IS NOT NULL
    AND sent_at IS NOT NULL
    AND public.current_app_role() = 'manager'
  );

CREATE OR REPLACE FUNCTION public.guard_permit_renewal_letter()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.current_app_role();
  v_signature text;
  v_manager_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_role <> 'expert'
       OR NEW.status <> 'draft'
       OR NEW.created_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.expert_reviewed_by IS NOT NULL
       OR NEW.manager_signed_by IS NOT NULL
       OR NEW.manager_signed_at IS NOT NULL
       OR NEW.manager_signed_name IS NOT NULL
       OR NEW.manager_signature_data_url IS NOT NULL
       OR NEW.sent_at IS NOT NULL
       OR NOT EXISTS (
         SELECT 1 FROM public.profiles p
         WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'expert'
           AND p.is_active AND p.approval_status = 'approved'
           AND p.is_license_expert = true
           AND COALESCE(p.is_disciplinary_committee, false) = false
       )
       OR NOT EXISTS (
         SELECT 1 FROM public.licenses l
         WHERE l.id = NEW.permit_id AND l.driver_id = NEW.driver_id
           AND l.permit_status IN ('approved','legacy') AND l.expires_on <= (now() AT TIME ZONE 'Asia/Tehran')::date
           AND NEW.renewed_expires_on > l.expires_on
       ) THEN
      RAISE EXCEPTION 'فقط کارشناس صدور می‌تواند برای پروانه منقضی‌شده پیش‌نویس تمدید بسازد';
    END IF;
    SELECT l.number, l.expires_on
      INTO NEW.previous_permit_number, NEW.previous_expires_on
    FROM public.licenses l
    WHERE l.id = NEW.permit_id AND l.driver_id = NEW.driver_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'پروانه پایه برای ثبت تمدید پیدا نشد';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'draft' AND v_role = 'expert' THEN
    IF OLD.created_by IS DISTINCT FROM (SELECT auth.uid())
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.permit_id IS DISTINCT FROM OLD.permit_id
       OR NEW.driver_id IS DISTINCT FROM OLD.driver_id
       OR NEW.status NOT IN ('draft','pending_manager')
       OR NEW.expert_reviewed_by IS DISTINCT FROM OLD.expert_reviewed_by
       OR NEW.expert_reviewed_at IS DISTINCT FROM OLD.expert_reviewed_at
       OR NEW.previous_permit_number IS DISTINCT FROM OLD.previous_permit_number
       OR NEW.previous_expires_on IS DISTINCT FROM OLD.previous_expires_on
       OR NEW.manager_signed_by IS NOT NULL
       OR NEW.manager_signed_at IS NOT NULL
       OR NEW.manager_signed_name IS NOT NULL
       OR NEW.manager_signature_data_url IS NOT NULL
       OR NEW.sent_at IS NOT NULL
       OR NOT EXISTS (
         SELECT 1 FROM public.licenses l
         WHERE l.id = NEW.permit_id AND l.expires_on < NEW.renewed_expires_on
       ) THEN
      RAISE EXCEPTION 'کارشناس فقط می‌تواند پیش‌نویس خود را ویرایش یا پس از بررسی به مدیر ارسال کند';
    END IF;
    IF NEW.status = 'pending_manager' THEN
      NEW.expert_reviewed_by := (SELECT auth.uid());
      NEW.expert_reviewed_at := now();
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'pending_manager' AND v_role = 'manager' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.licenses l
      WHERE l.id = OLD.permit_id
        AND l.driver_id = OLD.driver_id
        AND l.permit_status IN ('approved','legacy')
        AND l.number IS NOT DISTINCT FROM OLD.previous_permit_number
        AND l.expires_on = OLD.previous_expires_on
        AND l.expires_on <= (now() AT TIME ZONE 'Asia/Tehran')::date
        AND OLD.renewed_expires_on > l.expires_on
    ) THEN
      RAISE EXCEPTION 'پروانه از زمان تهیه پیش‌نویس تغییر کرده است؛ نامه را دوباره بررسی کنید';
    END IF;
    IF NEW.status <> 'sent'
       OR (to_jsonb(NEW) - ARRAY['status','manager_signed_by','manager_signed_name','manager_signed_at','manager_signature_data_url','sent_at','updated_at'])
          IS DISTINCT FROM
          (to_jsonb(OLD) - ARRAY['status','manager_signed_by','manager_signed_name','manager_signed_at','manager_signature_data_url','sent_at','updated_at']) THEN
      RAISE EXCEPTION 'مدیر فقط مجاز به امضای نهایی و ارسال نامه بررسی‌شده است؛ متن نامه قابل تغییر نیست';
    END IF;
    SELECT p.signature_data_url, p.full_name INTO v_signature, v_manager_name
    FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'manager' AND p.is_active
      AND p.approval_status = 'approved';
    IF v_signature IS NULL OR length(v_signature) < 40 OR v_signature NOT LIKE 'data:image/%' THEN
      RAISE EXCEPTION 'برای امضای نهایی، امضای معتبر مدیر سازمان باید در پروفایل ثبت شده باشد';
    END IF;
    NEW.manager_signed_by := (SELECT auth.uid());
    NEW.manager_signed_name := v_manager_name;
    NEW.manager_signed_at := now();
    NEW.manager_signature_data_url := v_signature;
    NEW.sent_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'این نامه تمدید قابل تغییر نیست یا دسترسی امضا ندارید';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_permit_renewal_letter() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_permit_renewal_letter ON public.permit_renewal_letters;
CREATE TRIGGER guard_permit_renewal_letter
  BEFORE INSERT OR UPDATE ON public.permit_renewal_letters
  FOR EACH ROW EXECUTE FUNCTION public.guard_permit_renewal_letter();


-- Create an unread driver inbox message in the same transaction as the manager's
-- signature. If the notification cannot be inserted, the dispatch is rolled back.
CREATE OR REPLACE FUNCTION public.notify_driver_of_signed_permit_renewal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM 'sent' AND NEW.status = 'sent' THEN
    IF NEW.manager_signed_by IS DISTINCT FROM (SELECT auth.uid())
       OR public.current_app_role() IS DISTINCT FROM 'manager' THEN
      RAISE EXCEPTION 'فقط مدیر سازمان می‌تواند تمدید را نهایی کند';
    END IF;

    -- Update the canonical permit record and notify the driver atomically.
    UPDATE public.licenses
    SET number = NEW.renewed_permit_number,
        permit_status = 'approved',
        issued_on = (now() AT TIME ZONE 'Asia/Tehran')::date,
        expires_on = NEW.renewed_expires_on,
        approved_by = NEW.manager_signed_by,
        approved_at = NEW.manager_signed_at,
        approval_signature_data_url = NEW.manager_signature_data_url
    WHERE id = NEW.permit_id
      AND driver_id = NEW.driver_id
      AND permit_status IN ('approved','legacy')
      AND number IS NOT DISTINCT FROM NEW.previous_permit_number
      AND expires_on = NEW.previous_expires_on
      AND expires_on <= (now() AT TIME ZONE 'Asia/Tehran')::date
      AND NEW.renewed_expires_on > expires_on;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'به‌روزرسانی پروانه انجام نشد؛ وضعیت پروانه تغییر کرده است';
    END IF;

    INSERT INTO public.driver_messages (sender_id, recipient_driver_id, body)
    VALUES (
      NEW.manager_signed_by,
      NEW.driver_id,
      'نامه تمدید پروانه شماره ' || NEW.renewed_permit_number
        || ' با امضای مدیر سازمان صادر شد. برای مشاهده و چاپ به پنل راننده مراجعه کنید.'
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_driver_of_signed_permit_renewal() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_driver_of_signed_permit_renewal ON public.permit_renewal_letters;
CREATE TRIGGER notify_driver_of_signed_permit_renewal
  AFTER UPDATE OF status ON public.permit_renewal_letters
  FOR EACH ROW EXECUTE FUNCTION public.notify_driver_of_signed_permit_renewal();
