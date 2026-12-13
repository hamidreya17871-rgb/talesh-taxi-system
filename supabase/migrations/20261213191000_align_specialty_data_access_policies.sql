-- Keep database RLS and Storage access aligned with the role gates in the UI.
-- Managers (including the system admin via current_app_role) retain full access.

DROP POLICY IF EXISTS staff_select_archive_documents ON public.archive_documents;
CREATE POLICY staff_select_archive_documents ON public.archive_documents
FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR (
    current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
        AND (
          p.is_secretariat_expert
          OR (p.is_disciplinary_committee AND NOT p.is_secretariat_expert AND category = 'committee')
        )
    )
  )
);

DROP POLICY IF EXISTS staff_insert_archive_documents ON public.archive_documents;
CREATE POLICY staff_insert_archive_documents ON public.archive_documents
FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = (SELECT auth.uid())
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (
            p.is_secretariat_expert
            OR (p.is_disciplinary_committee AND NOT p.is_secretariat_expert AND category = 'committee')
          )
      )
    )
  )
);

DROP POLICY IF EXISTS staff_archive_archive_documents ON public.archive_documents;
CREATE POLICY staff_archive_archive_documents ON public.archive_documents
FOR UPDATE TO authenticated
USING (
  current_app_role() = 'manager'
  OR (
    current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
        AND (
          p.is_secretariat_expert
          OR (p.is_disciplinary_committee AND NOT p.is_secretariat_expert AND category = 'committee')
        )
    )
  )
)
WITH CHECK (
  archived_at IS NOT NULL
  AND archived_by = (SELECT auth.uid())
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (
            p.is_secretariat_expert
            OR (p.is_disciplinary_committee AND NOT p.is_secretariat_expert AND category = 'committee')
          )
      )
    )
  )
);

DROP POLICY IF EXISTS staff_read_archive_audit_log ON public.archive_document_audit_log;
CREATE POLICY staff_read_archive_audit_log ON public.archive_document_audit_log
FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
      AND (
        p.is_secretariat_expert
        OR (
          p.is_disciplinary_committee
          AND NOT p.is_secretariat_expert
          AND EXISTS (
            SELECT 1 FROM public.archive_documents d
            WHERE d.id = archive_document_audit_log.document_id
              AND d.category = 'committee'
          )
        )
      )
  )
);

DROP POLICY IF EXISTS staff_read_archive_files ON storage.objects;
CREATE POLICY staff_read_archive_files ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'archive-documents'
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (
            p.is_secretariat_expert
            OR (
              p.is_disciplinary_committee
              AND NOT p.is_secretariat_expert
              AND (storage.foldername(name))[1] = 'committee'
            )
          )
      )
    )
  )
);

DROP POLICY IF EXISTS staff_upload_archive_files ON storage.objects;
CREATE POLICY staff_upload_archive_files ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'archive-documents'
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (
            p.is_secretariat_expert
            OR (
              p.is_disciplinary_committee
              AND NOT p.is_secretariat_expert
              AND (storage.foldername(name))[1] = 'committee'
            )
          )
      )
    )
  )
);

DROP POLICY IF EXISTS staff_select_licenses ON public.licenses;
CREATE POLICY staff_select_licenses ON public.licenses
FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR (
    current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
        AND p.is_license_expert
    )
  )
);

DROP POLICY IF EXISTS staff_read_license_files ON storage.objects;
CREATE POLICY staff_read_license_files ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'driver-licenses'
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND p.is_license_expert
      )
    )
  )
);

DROP POLICY IF EXISTS staff_read_renewal_documents ON storage.objects;
CREATE POLICY staff_read_renewal_documents ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'driver-renewal-documents'
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND p.is_license_expert
      )
    )
  )
);

DROP POLICY IF EXISTS driver_requests_staff_select ON public.driver_requests;
CREATE POLICY driver_requests_staff_select ON public.driver_requests
FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR (
    deleted_at IS NULL
    AND current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
        AND (NOT p.is_disciplinary_committee OR p.is_secretariat_expert)
    )
  )
);

DROP POLICY IF EXISTS driver_requests_staff_update ON public.driver_requests;
CREATE POLICY driver_requests_staff_update ON public.driver_requests
FOR UPDATE TO authenticated
USING (
  deleted_at IS NULL
  AND status IN ('pending', 'in_review')
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (NOT p.is_disciplinary_committee OR p.is_secretariat_expert)
      )
    )
  )
)
WITH CHECK (
  deleted_at IS NULL
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (NOT p.is_disciplinary_committee OR p.is_secretariat_expert)
      )
    )
  )
  AND (
    (status = 'in_review' AND responded_by IS NULL AND responded_at IS NULL)
    OR (status IN ('answered', 'rejected') AND responded_by = (SELECT auth.uid()) AND responded_at IS NOT NULL AND response IS NOT NULL)
  )
);

DROP POLICY IF EXISTS driver_request_attachments_select_own_or_staff ON public.driver_request_attachments;
CREATE POLICY driver_request_attachments_select_own_or_staff ON public.driver_request_attachments
FOR SELECT TO authenticated
USING (
  current_app_role() = 'manager'
  OR (
    EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id = driver_request_attachments.request_id
        AND r.deleted_at IS NULL
        AND current_app_role() = 'expert'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
            AND (NOT p.is_disciplinary_committee OR p.is_secretariat_expert)
        )
    )
  )
  OR EXISTS (
    SELECT 1 FROM public.driver_requests r
    WHERE r.id = driver_request_attachments.request_id
      AND r.deleted_at IS NULL
      AND r.user_id = (SELECT auth.uid())
      AND r.driver_id = current_driver_id()
  )
);

DROP POLICY IF EXISTS driver_request_files_read_own_or_staff ON storage.objects;
CREATE POLICY driver_request_files_read_own_or_staff ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'driver-request-files'
  AND (
    current_app_role() = 'manager'
    OR (
      current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert' AND p.is_active AND p.approval_status = 'approved'
          AND (NOT p.is_disciplinary_committee OR p.is_secretariat_expert)
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.driver_requests r
      WHERE r.id::text = (storage.foldername(name))[2]
        AND r.deleted_at IS NULL
        AND r.user_id = (SELECT auth.uid())
        AND r.driver_id = current_driver_id()
    )
  )
);
