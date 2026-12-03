-- System administrators can administer Secretariat drafts, referrals, templates,
-- attachments and operational settings. Legal review/signature/dispatch transitions
-- remain governed by guard_outgoing_letter_workflow (expert/manager plus active system-admin override).

-- Letters: admin can read and manage drafts; the workflow trigger remains the
-- authority for expert review and manager signature/dispatch transitions.
DROP POLICY IF EXISTS staff_select_letters ON public.letters;
CREATE POLICY staff_select_letters
ON public.letters FOR SELECT TO authenticated
USING (
  public.current_app_role() IN ('manager','admin')
  OR (
    public.current_app_role() = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false)
        AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
    )
  )
);

DROP POLICY IF EXISTS staff_insert_letters ON public.letters;
CREATE POLICY staff_insert_letters
ON public.letters FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee, false)
        AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS staff_update_letters ON public.letters;
CREATE POLICY staff_update_letters
ON public.letters FOR UPDATE TO authenticated
USING (
  public.current_app_role() IN ('manager','admin')
  OR (
    public.current_app_role() = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false)
        AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
    )
  )
)
WITH CHECK (
  public.current_app_role() IN ('manager','admin')
  OR (
    public.current_app_role() = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false)
        AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
    )
  )
);

-- Letter attachments: admin can read/upload and remove files only before
-- manager signature. Signed letters remain immutable.
DROP POLICY IF EXISTS letter_attachments_staff_select ON public.letter_attachments;
CREATE POLICY letter_attachments_staff_select
ON public.letter_attachments FOR SELECT TO authenticated
USING (
  public.current_app_role() IN ('manager','admin')
  OR (
    public.current_app_role() = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND COALESCE(p.is_disciplinary_committee, false)
        AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
    )
  )
);

DROP POLICY IF EXISTS letter_attachments_staff_insert ON public.letter_attachments;
CREATE POLICY letter_attachments_staff_insert
ON public.letter_attachments FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.letters l WHERE l.id = letter_id)
  AND (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee, false)
        AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS letter_attachments_manager_delete ON public.letter_attachments;
CREATE POLICY letter_attachments_manager_delete
ON public.letter_attachments FOR DELETE TO authenticated
USING (
  public.current_app_role() IN ('manager','admin')
  AND EXISTS (
    SELECT 1 FROM public.letters l
    WHERE l.id = letter_id
      AND l.manager_signed_at IS NULL
      AND l.status NOT IN ('امضا شده','صادر شده','در انتظار پاسخ','مختومه')
  )
);

-- Referral creation and completion: admin can administer the queue, while
-- experts can complete only referrals assigned to themselves.
DROP POLICY IF EXISTS letter_referrals_manager_read_all ON public.letter_referrals;

DROP POLICY IF EXISTS letter_referrals_recipient_complete ON public.letter_referrals;
CREATE POLICY letter_referrals_recipient_complete
ON public.letter_referrals FOR UPDATE TO authenticated
USING (
  status = 'pending'
  AND (SELECT public.current_app_role()) IN ('manager','admin','expert')
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      referred_to = (SELECT auth.uid())
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.is_disciplinary_committee
          AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
)
WITH CHECK (
  status = 'done'
  AND completed_by = (SELECT auth.uid())
  AND completed_at IS NOT NULL
  AND (SELECT public.current_app_role()) IN ('manager','admin','expert')
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      referred_to = (SELECT auth.uid())
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.is_disciplinary_committee
          AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS staff_insert_letter_referrals ON public.letter_referrals;
CREATE POLICY staff_insert_letter_referrals
ON public.letter_referrals FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND private.is_active_staff_user(referred_to)
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS staff_select_letter_referrals ON public.letter_referrals;
CREATE POLICY staff_select_letter_referrals
ON public.letter_referrals FOR SELECT TO authenticated
USING (
  (SELECT public.current_app_role()) IN ('manager','admin')
  OR (
    (SELECT public.current_app_role()) = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
    )
  )
);

DROP POLICY IF EXISTS letter_workflow_events_read ON public.letter_workflow_events;
CREATE POLICY letter_workflow_events_read
ON public.letter_workflow_events FOR SELECT TO authenticated
USING (
  (SELECT public.current_app_role()) IN ('manager','admin')
  OR actor_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.letter_referrals r
    WHERE r.id = letter_workflow_events.referral_id
      AND (r.referred_to = (SELECT auth.uid()) OR r.created_by = (SELECT auth.uid()))
  )
  OR EXISTS (
    SELECT 1 FROM public.letter_referrals r
    WHERE r.letter_id = letter_workflow_events.letter_id
      AND (r.referred_to = (SELECT auth.uid()) OR r.created_by = (SELECT auth.uid()))
  )
);

-- Minute templates and operational deadline settings.
DROP POLICY IF EXISTS letter_minute_templates_staff_select ON public.letter_minute_templates;
CREATE POLICY letter_minute_templates_staff_select
ON public.letter_minute_templates FOR SELECT TO authenticated
USING (
  (SELECT public.current_app_role()) IN ('manager','admin')
  OR (
    (SELECT public.current_app_role()) = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
    )
  )
);

DROP POLICY IF EXISTS letter_minute_templates_staff_insert ON public.letter_minute_templates;
CREATE POLICY letter_minute_templates_staff_insert
ON public.letter_minute_templates FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS letter_minute_templates_staff_update ON public.letter_minute_templates;
CREATE POLICY letter_minute_templates_staff_update
ON public.letter_minute_templates FOR UPDATE TO authenticated
USING (
  ((created_by = (SELECT auth.uid())) OR (SELECT public.current_app_role()) IN ('manager','admin'))
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
)
WITH CHECK (
  ((created_by = (SELECT auth.uid())) OR (SELECT public.current_app_role()) IN ('manager','admin'))
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS letter_minute_templates_staff_delete ON public.letter_minute_templates;
CREATE POLICY letter_minute_templates_staff_delete
ON public.letter_minute_templates FOR DELETE TO authenticated
USING (
  ((created_by = (SELECT auth.uid())) OR (SELECT public.current_app_role()) IN ('manager','admin'))
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
      )
    )
  )
);

DROP POLICY IF EXISTS letter_priority_settings_manager_update ON public.letter_priority_settings;
CREATE POLICY letter_priority_settings_manager_update
ON public.letter_priority_settings FOR UPDATE TO authenticated
USING ((SELECT public.current_app_role()) IN ('manager','admin'))
WITH CHECK ((SELECT public.current_app_role()) IN ('manager','admin'));

DROP POLICY IF EXISTS letter_official_holidays_manager_read ON public.letter_official_holidays;
CREATE POLICY letter_official_holidays_manager_read
ON public.letter_official_holidays FOR SELECT TO authenticated
USING ((SELECT public.current_app_role()) IN ('manager','admin'));

DROP POLICY IF EXISTS letter_official_holidays_manager_insert ON public.letter_official_holidays;
CREATE POLICY letter_official_holidays_manager_insert
ON public.letter_official_holidays FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.current_app_role()) IN ('manager','admin')
  AND created_by = (SELECT auth.uid())
);

DROP POLICY IF EXISTS letter_official_holidays_manager_delete ON public.letter_official_holidays;
CREATE POLICY letter_official_holidays_manager_delete
ON public.letter_official_holidays FOR DELETE TO authenticated
USING ((SELECT public.current_app_role()) IN ('manager','admin'));

-- Staff driver messages are also available to the system administrator.
DROP POLICY IF EXISTS staff_select_driver_messages ON public.driver_messages;
CREATE POLICY staff_select_driver_messages
ON public.driver_messages FOR SELECT TO authenticated
USING (
  (SELECT public.current_app_role()) IN ('manager','admin')
  OR (
    (SELECT public.current_app_role()) = 'expert'
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
    )
  )
);

DROP POLICY IF EXISTS staff_insert_driver_messages ON public.driver_messages;
CREATE POLICY staff_insert_driver_messages
ON public.driver_messages FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.current_app_role()) IN ('manager','admin','expert')
  AND sender_id = (SELECT auth.uid())
  AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid()) AND p.is_disciplinary_committee
        AND p.is_secretariat_expert IS NOT TRUE
  )
);

DROP POLICY IF EXISTS manager_delete_driver_messages ON public.driver_messages;
CREATE POLICY manager_delete_driver_messages
ON public.driver_messages FOR DELETE TO authenticated
USING ((SELECT public.current_app_role()) IN ('manager','admin'));

-- A failed receipt/attachment operation must be able to clean up its unlinked
-- storage object. Signed letter attachments remain protected.
DROP POLICY IF EXISTS staff_delete_letter_files ON storage.objects;
CREATE POLICY staff_delete_letter_files
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'archive-documents'
  AND (storage.foldername(name))[1] = 'letters'
  AND (SELECT public.current_app_role()) IN ('manager','admin')
  AND (
    EXISTS (
      SELECT 1
      FROM public.letter_attachments a
      JOIN public.letters l ON l.id = a.letter_id
      WHERE a.storage_path = name
        AND l.manager_signed_at IS NULL
        AND l.status NOT IN ('امضا شده','صادر شده','در انتظار پاسخ','مختومه')
    )
    OR EXISTS (
      SELECT 1 FROM public.letters l
      WHERE l.id::text = (storage.foldername(name))[2]
        AND name LIKE 'letters/' || l.id::text || '/delivery-receipt-%'
        AND l.delivery_receipt_path IS DISTINCT FROM name
    )
    OR EXISTS (
      SELECT 1 FROM public.letters l
      WHERE l.id::text = (storage.foldername(name))[2]
        AND l.manager_signed_at IS NULL
        AND l.status NOT IN ('امضا شده','صادر شده','در انتظار پاسخ','مختومه')
        AND NOT EXISTS (
          SELECT 1 FROM public.letter_attachments a WHERE a.storage_path = name
        )
    )
  )
);

-- The organization manager and active system administrator may sign/dispatch under
-- the explicit database workflow guard. Permanent deletion of signed letters remains
-- manager-only under prevent_signed_letter_delete and prevent_admin_record_hard_delete.
CREATE OR REPLACE FUNCTION public.create_letter_referral(
  p_letter_id uuid,
  p_referred_to uuid,
  p_action text,
  p_note text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_referral_id uuid;
  v_role text;
  v_direction text;
  v_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;

  SELECT p.role
    INTO v_role
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.role IN ('manager', 'expert', 'admin')
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND NOT (COALESCE(p.is_disciplinary_committee, false) AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('review', 'follow-up', 'signature') THEN
    RAISE EXCEPTION 'نوع ارجاع معتبر نیست.' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND length(p_note) > 2000 THEN
    RAISE EXCEPTION 'توضیح ارجاع بیش از حد مجاز است.' USING ERRCODE = '22023';
  END IF;
  IF p_referred_to IS NULL OR p_referred_to = auth.uid() OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = p_referred_to
      AND p.role IN ('manager', 'expert')
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND NOT (COALESCE(p.is_disciplinary_committee, false) AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE)
  ) THEN
    RAISE EXCEPTION 'گیرنده ارجاع فعال و تأییدشده نیست.' USING ERRCODE = '23514';
  END IF;

  SELECT l.direction, l.status
    INTO v_direction, v_status
  FROM public.letters l
  WHERE l.id = p_letter_id
    AND l.deleted_at IS NULL
    AND l.status NOT IN ('امضا شده', 'مختومه')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نامه پیدا نشد، بایگانی شده یا امکان ارجاع ندارد.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing' AND v_status IN ('امضا شده', 'مختومه') THEN
    RAISE EXCEPTION 'نامه امضا شده یا مختومه امکان ارجاع مجدد ندارد.' USING ERRCODE = '23514';
  END IF;

  IF v_direction = 'outgoing'
     AND v_status IN ('صادر شده', 'در انتظار پاسخ')
     AND p_action <> 'follow-up' THEN
    RAISE EXCEPTION 'پس از صدور نامه، فقط ارجاع برای پیگیری مجاز است.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.letter_referrals (letter_id, referred_to, action, note, created_by)
  VALUES (p_letter_id, p_referred_to, p_action, NULLIF(btrim(p_note), ''), auth.uid())
  RETURNING id INTO v_referral_id;

  IF v_direction <> 'outgoing' THEN
    UPDATE public.letters SET status = 'ارجاع شده' WHERE id = p_letter_id;
  END IF;

  RETURN v_referral_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_letter_referral(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_letter_referral(uuid, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_monthly_secretariat_performance(
  p_month_start date,
  p_month_end date
)
RETURNS TABLE(
  staff_user_id uuid,
  staff_name text,
  assigned_count bigint,
  completed_count bigint,
  pending_at_month_end bigint,
  overdue_at_month_end bigint,
  average_response_hours numeric,
  on_time_completed bigint,
  on_time_eligible bigint
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  WITH bounds AS (
    SELECT
      (p_month_start::timestamp AT TIME ZONE 'Asia/Tehran') AS month_start,
      (p_month_end::timestamp AT TIME ZONE 'Asia/Tehran') AS month_end,
      LEAST((p_month_end::timestamp AT TIME ZONE 'Asia/Tehran'), now()) AS as_of
  ),
  experts AS (
    SELECT p.user_id, p.full_name
    FROM public.profiles p
    WHERE p.role = 'expert'
      AND p.is_active = true
      AND p.approval_status = 'approved'
      AND NOT (COALESCE(p.is_disciplinary_committee, false) AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE)
  )
  SELECT
    e.user_id,
    e.full_name,
    COUNT(r.id) FILTER (
      WHERE r.created_at >= b.month_start AND r.created_at < b.month_end
    ) AS assigned_count,
    COUNT(r.id) FILTER (
      WHERE r.completed_at >= b.month_start AND r.completed_at < b.month_end
    ) AS completed_count,
    COUNT(r.id) FILTER (
      WHERE b.as_of > b.month_start
        AND r.created_at < b.as_of
        AND (
          r.status = 'pending'
          OR (r.status = 'done' AND r.completed_at >= b.as_of)
        )
    ) AS pending_at_month_end,
    COUNT(r.id) FILTER (
      WHERE b.as_of > b.month_start
        AND r.created_at < b.as_of
        AND r.due_at < b.as_of
        AND (
          r.status = 'pending'
          OR (r.status = 'done' AND r.completed_at >= b.as_of)
        )
    ) AS overdue_at_month_end,
    ROUND((
      AVG(EXTRACT(EPOCH FROM (r.completed_at - r.created_at)) / 3600.0)
      FILTER (
        WHERE r.completed_at >= b.month_start
          AND r.completed_at < b.month_end
          AND r.completed_at >= r.created_at
      )
    )::numeric, 1) AS average_response_hours,
    COUNT(r.id) FILTER (
      WHERE r.completed_at >= b.month_start
        AND r.completed_at < b.month_end
        AND r.due_at IS NOT NULL
        AND r.completed_at <= r.due_at
    ) AS on_time_completed,
    COUNT(r.id) FILTER (
      WHERE r.completed_at >= b.month_start
        AND r.completed_at < b.month_end
        AND r.due_at IS NOT NULL
    ) AS on_time_eligible
  FROM experts e
  CROSS JOIN bounds b
  LEFT JOIN public.letter_referrals r ON r.referred_to = e.user_id
  WHERE p_month_start IS NOT NULL
    AND p_month_end IS NOT NULL
    AND p_month_start < p_month_end
    AND (SELECT public.current_app_role()) IN ('manager','admin')
  GROUP BY e.user_id, e.full_name
  ORDER BY e.full_name;
$function$;

REVOKE ALL ON FUNCTION public.get_monthly_secretariat_performance(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_monthly_secretariat_performance(date, date) TO authenticated;


-- Final immutability guard: metadata and object uploads must both reject
-- attachments to signed, dispatched, closed, or deleted letters. UI checks are
-- not a security boundary; enforce this at the database and Storage layers.
DROP POLICY IF EXISTS letter_attachments_staff_insert ON public.letter_attachments;
CREATE POLICY letter_attachments_staff_insert
ON public.letter_attachments FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.letters l
    WHERE l.id = letter_id
      AND l.deleted_at IS NULL
      AND l.manager_signed_at IS NULL
      AND COALESCE(l.status, '') NOT IN ('امضا شده','صادر شده','در انتظار پاسخ','مختومه')
  )
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee, false)
          AND COALESCE(p.is_secretariat_expert, false) IS NOT TRUE
      )
    )
  )
);

-- The bucket-wide archive upload policy is permissive by default. Narrow its
-- letters/ path so direct Storage API calls cannot bypass letter immutability.
DROP POLICY IF EXISTS staff_upload_archive_files ON storage.objects;
CREATE POLICY staff_upload_archive_files
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'archive-documents'
  AND (
    (SELECT public.current_app_role()) IN ('manager','admin')
    OR (
      (SELECT public.current_app_role()) = 'expert'
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND COALESCE(p.is_disciplinary_committee, false)
        )
        OR (storage.foldername(name))[1] = 'committee'
      )
    )
  )
  AND (
    COALESCE((storage.foldername(name))[1], '') <> 'letters'
    OR EXISTS (
      SELECT 1
      FROM public.letters l
      WHERE l.id::text = (storage.foldername(name))[2]
        AND l.deleted_at IS NULL
        AND l.manager_signed_at IS NULL
        AND COALESCE(l.status, '') NOT IN ('امضا شده','صادر شده','در انتظار پاسخ','مختومه')
    )
  )
);
