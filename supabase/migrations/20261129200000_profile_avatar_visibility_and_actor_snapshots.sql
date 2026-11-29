-- Make employee avatars visible inside the authenticated workspace while preserving self-only writes.
DROP POLICY IF EXISTS profile_photos_select_self_or_staff ON public.profile_photos;
CREATE POLICY profile_photos_select_authenticated
  ON public.profile_photos FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS driver_avatars_read_self_or_staff ON storage.objects;
CREATE POLICY driver_avatars_read_authenticated
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'driver-avatars');

-- The image objects remain private and every write/delete policy remains restricted to the owner's UUID folder.
ALTER TABLE public.line_violation_report_events
  ADD COLUMN IF NOT EXISTS actor_name_snapshot text,
  ADD COLUMN IF NOT EXISTS actor_role_snapshot text;

UPDATE public.line_violation_report_events e
SET actor_name_snapshot = p.full_name,
    actor_role_snapshot = p.role
FROM public.profiles p
WHERE p.user_id = e.actor_id
  AND (e.actor_name_snapshot IS NULL OR e.actor_role_snapshot IS NULL);

CREATE OR REPLACE FUNCTION public.log_line_violation_report_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_changes jsonb := '{}'::jsonb;
  v_old jsonb;
  v_new jsonb;
  v_field text;
  v_actor_name text;
  v_actor_role text;
  v_fields text[] := ARRAY[
    'status','reviewed_by','reviewed_at','review_note',
    'settlement_note','settlement_attempted_at','committee_referred_at',
    'committee_decision','committee_note','committee_decided_by','committee_decided_at',
    'settlement_approved_by','settlement_approved_at','settlement_order_note',
    'referral_order_by','referral_order_at','referral_order_note',
    'verdict_approved_by','verdict_approved_at','verdict_order_note'
  ];
  v_event_type text;
BEGIN
  SELECT p.full_name, p.role INTO v_actor_name, v_actor_role
  FROM public.profiles p WHERE p.user_id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.line_violation_report_events(
      report_id, actor_id, actor_name_snapshot, actor_role_snapshot,
      old_status, new_status, event_type, changed_fields
    ) VALUES (
      NEW.id, auth.uid(), v_actor_name, v_actor_role, NULL, NEW.status, 'created',
      jsonb_build_object('status', jsonb_build_object('old', NULL, 'new', NEW.status))
    );
    RETURN NEW;
  END IF;

  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);
  FOREACH v_field IN ARRAY v_fields LOOP
    IF v_old -> v_field IS DISTINCT FROM v_new -> v_field THEN
      v_changes := v_changes || jsonb_build_object(
        v_field, jsonb_build_object('old', v_old -> v_field, 'new', v_new -> v_field)
      );
    END IF;
  END LOOP;

  IF v_changes <> '{}'::jsonb THEN
    v_event_type := CASE WHEN OLD.status IS DISTINCT FROM NEW.status
      THEN 'status_changed' ELSE 'workflow_details_changed' END;
    INSERT INTO public.line_violation_report_events(
      report_id, actor_id, actor_name_snapshot, actor_role_snapshot,
      old_status, new_status, event_type, changed_fields
    ) VALUES (
      NEW.id, auth.uid(), v_actor_name, v_actor_role,
      OLD.status, NEW.status, v_event_type, v_changes
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_line_violation_report_status() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS report_events_read_authorized ON public.line_violation_report_events;
CREATE POLICY report_events_read_authorized
  ON public.line_violation_report_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = line_violation_report_events.report_id
        AND (
          r.reporter_user_id = (select auth.uid())
          OR public.current_app_role() IN ('admin','manager')
          OR (
            public.current_app_role() = 'expert'
            AND (
              NOT EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.user_id = (select auth.uid()) AND p.is_disciplinary_committee
              )
              OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.user_id = (select auth.uid()) AND p.is_disciplinary_committee
                  AND r.status IN ('ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی')
              )
            )
          )
        )
    )
  );
