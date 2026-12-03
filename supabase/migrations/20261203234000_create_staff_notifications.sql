-- Align the staff notification inbox with the existing letter-workflow schema.
CREATE TABLE IF NOT EXISTS public.staff_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  notification_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  letter_id uuid REFERENCES public.letters(id) ON DELETE CASCADE,
  referral_id uuid REFERENCES public.letter_referrals(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT staff_notifications_referral_type_key UNIQUE (referral_id, notification_type)
);

CREATE INDEX IF NOT EXISTS staff_notifications_user_created_idx
  ON public.staff_notifications (user_id, created_at DESC);

ALTER TABLE public.staff_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_notifications FROM anon, PUBLIC;
GRANT SELECT ON public.staff_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.staff_notifications TO authenticated;

DROP POLICY IF EXISTS staff_notifications_read_own ON public.staff_notifications;
CREATE POLICY staff_notifications_read_own
  ON public.staff_notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS system_admin_read_all_staff_notifications ON public.staff_notifications;
CREATE POLICY system_admin_read_all_staff_notifications
  ON public.staff_notifications FOR SELECT TO authenticated
  USING (public.is_system_admin());

DROP POLICY IF EXISTS staff_notifications_mark_own ON public.staff_notifications;
CREATE POLICY staff_notifications_mark_own
  ON public.staff_notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND read_at IS NULL)
  WITH CHECK (user_id = auth.uid() AND read_at IS NOT NULL);
