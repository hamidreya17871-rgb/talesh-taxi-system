-- Staff notification inbox. Each notification is stored per recipient so read state
-- is private to that recipient and never shared across the whole organization.
CREATE TABLE IF NOT EXISTS public.staff_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS staff_notifications_recipient_created_idx
  ON public.staff_notifications (recipient_user_id, created_at DESC);

ALTER TABLE public.staff_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_notifications FROM anon, PUBLIC;
GRANT SELECT ON public.staff_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.staff_notifications TO authenticated;

DROP POLICY IF EXISTS staff_notifications_recipient_read ON public.staff_notifications;
CREATE POLICY staff_notifications_recipient_read
  ON public.staff_notifications FOR SELECT TO authenticated
  USING (
    recipient_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.is_active AND p.approval_status = 'approved'
    )
  );

DROP POLICY IF EXISTS system_admin_read_all_staff_notifications ON public.staff_notifications;
CREATE POLICY system_admin_read_all_staff_notifications
  ON public.staff_notifications FOR SELECT TO authenticated
  USING (public.is_system_admin());

DROP POLICY IF EXISTS staff_notifications_recipient_mark_read ON public.staff_notifications;
CREATE POLICY staff_notifications_recipient_mark_read
  ON public.staff_notifications FOR UPDATE TO authenticated
  USING (recipient_user_id = auth.uid() AND read_at IS NULL)
  WITH CHECK (recipient_user_id = auth.uid() AND read_at IS NOT NULL);

DROP POLICY IF EXISTS system_admin_insert_staff_notifications ON public.staff_notifications;
CREATE POLICY system_admin_insert_staff_notifications
  ON public.staff_notifications FOR INSERT TO authenticated
  WITH CHECK (public.is_system_admin() AND created_by = auth.uid());

GRANT INSERT ON public.staff_notifications TO authenticated;
