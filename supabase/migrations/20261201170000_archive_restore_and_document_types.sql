-- Reversible archive restoration, explicit document classification and broader safe file support.
ALTER TABLE public.archive_documents
  ADD COLUMN IF NOT EXISTS document_type text NOT NULL DEFAULT 'other';

ALTER TABLE public.archive_documents
  DROP CONSTRAINT IF EXISTS archive_documents_document_type_check;
ALTER TABLE public.archive_documents
  ADD CONSTRAINT archive_documents_document_type_check
  CHECK (document_type IN (
    'incoming_letter','attachment','identity','license','vehicle_card',
    'insurance','ownership_transfer','inspection_report','committee_decision','other'
  )) NOT VALID;
ALTER TABLE public.archive_documents
  VALIDATE CONSTRAINT archive_documents_document_type_check;

-- The UI supports ownership-transfer files; align the database category constraint.
ALTER TABLE public.archive_documents
  DROP CONSTRAINT IF EXISTS archive_documents_category_check;
ALTER TABLE public.archive_documents
  ADD CONSTRAINT archive_documents_category_check
  CHECK (category IN ('driver','vehicle','inspection','committee','other','ownership_transfer')) NOT VALID;
ALTER TABLE public.archive_documents
  VALIDATE CONSTRAINT archive_documents_category_check;

-- Ownership-transfer records may reference both a vehicle and (optionally) a driver.
-- Relax the original mutually-exclusive category checks without weakening ordinary
-- driver/vehicle document requirements.
DO $
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.archive_documents'::regclass
      AND contype = 'c'
      AND (
        pg_catalog.pg_get_constraintdef(oid) ILIKE '%driver_id IS NULL%'
        OR pg_catalog.pg_get_constraintdef(oid) ILIKE '%vehicle_id IS NULL%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.archive_documents DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $;

ALTER TABLE public.archive_documents
  ADD CONSTRAINT archive_documents_driver_category_consistency_check
    CHECK (driver_id IS NULL OR category IN ('driver','ownership_transfer')) NOT VALID,
  ADD CONSTRAINT archive_documents_vehicle_category_consistency_check
    CHECK (vehicle_id IS NULL OR category IN ('vehicle','ownership_transfer')) NOT VALID,
  ADD CONSTRAINT archive_documents_transfer_vehicle_required_check
    CHECK (category <> 'ownership_transfer' OR vehicle_id IS NOT NULL) NOT VALID;

ALTER TABLE public.archive_documents
  VALIDATE CONSTRAINT archive_documents_driver_category_consistency_check;
ALTER TABLE public.archive_documents
  VALIDATE CONSTRAINT archive_documents_vehicle_category_consistency_check;
ALTER TABLE public.archive_documents
  VALIDATE CONSTRAINT archive_documents_transfer_vehicle_required_check;

UPDATE storage.buckets
SET file_size_limit = 20971520,
    allowed_mime_types = ARRAY[
      'application/pdf','image/jpeg','image/png','image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
WHERE id = 'archive-documents';

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.archive_document_audit_log'::regclass
      AND contype = 'c'
      AND pg_catalog.pg_get_constraintdef(oid) ILIKE '%action%'
  LOOP
    EXECUTE format('ALTER TABLE public.archive_document_audit_log DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.archive_document_audit_log
  ADD CONSTRAINT archive_document_audit_log_action_check
  CHECK (action IN ('uploaded','archived','restored','permanently_deleted')) NOT VALID;
ALTER TABLE public.archive_document_audit_log
  VALIDATE CONSTRAINT archive_document_audit_log_action_check;

CREATE OR REPLACE FUNCTION public.write_admin_record_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_id uuid;
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
    v_id := (v_new ->> 'id')::uuid;
    v_action := CASE WHEN TG_TABLE_NAME = 'letters' THEN 'created' ELSE 'uploaded' END;
  ELSIF TG_OP = 'DELETE' THEN
    -- Preserve the existing permanent-letter-deletion audit contract.
    v_old := to_jsonb(OLD);
    v_id := (v_old ->> 'id')::uuid;
    v_action := 'permanently_deleted';
  ELSE
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_id := (v_new ->> 'id')::uuid;
    IF TG_TABLE_NAME = 'letters' THEN
      v_action := CASE WHEN (v_old ->> 'deleted_at') IS NULL AND (v_new ->> 'deleted_at') IS NOT NULL THEN 'archived' ELSE 'updated' END;
    ELSE
      v_action := CASE
        WHEN (v_old ->> 'archived_at') IS NULL AND (v_new ->> 'archived_at') IS NOT NULL THEN 'archived'
        WHEN (v_old ->> 'archived_at') IS NOT NULL AND (v_new ->> 'archived_at') IS NULL THEN 'restored'
        ELSE 'uploaded'
      END;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'letters' THEN
    INSERT INTO public.letter_audit_log(letter_id, actor_id, action, old_record, new_record)
    VALUES (v_id, auth.uid(), v_action, v_old, v_new);
  ELSE
    INSERT INTO public.archive_document_audit_log(document_id, actor_id, action, old_record, new_record)
    VALUES (v_id, auth.uid(), v_action, v_old, v_new);
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$;

-- This is a trigger-only SECURITY DEFINER function, not a client RPC endpoint.
-- Existing triggers continue to invoke it, while API roles cannot call it directly.
REVOKE ALL ON FUNCTION public.write_admin_record_audit() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.restore_archive_document(p_document_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_category text;
  v_archived_at timestamptz;
  v_committee_only boolean;
BEGIN
  v_role := public.current_app_role();
  IF v_role IS NULL OR v_role NOT IN ('manager','expert','admin') THEN
    RAISE EXCEPTION 'Only authorized archive staff may restore documents';
  END IF;

  SELECT d.category, d.archived_at
    INTO v_category, v_archived_at
  FROM public.archive_documents AS d
  WHERE d.id = p_document_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Archive document was not found'; END IF;

  SELECT COALESCE(p.is_disciplinary_committee, false)
    INTO v_committee_only
  FROM public.profiles AS p
  WHERE p.user_id = auth.uid()
  LIMIT 1;

  IF v_role = 'expert' AND COALESCE(v_committee_only, false) AND v_category <> 'committee' THEN
    RAISE EXCEPTION 'Committee-only staff may restore committee documents only';
  END IF;
  IF v_archived_at IS NULL THEN
    RAISE EXCEPTION 'Document is already active';
  END IF;

  UPDATE public.archive_documents
  SET archived_at = NULL, archived_by = NULL
  WHERE id = p_document_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_archive_document(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_archive_document(uuid) TO authenticated;

-- Align archive table permissions with the actual soft-archive UI and role model.
-- Committee-only experts may access only committee documents; managers/admins and
-- non-committee experts retain the broader archive workspace.
GRANT UPDATE (archived_at, archived_by) ON public.archive_documents TO authenticated;

DROP POLICY IF EXISTS staff_select_archive_documents ON public.archive_documents;
CREATE POLICY staff_select_archive_documents ON public.archive_documents
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND COALESCE(p.is_disciplinary_committee,false) = true
        )
        OR category = 'committee'
      )
    )
  );

DROP POLICY IF EXISTS staff_insert_archive_documents ON public.archive_documents;
CREATE POLICY staff_insert_archive_documents ON public.archive_documents
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND (
      public.current_app_role() IN ('manager','admin')
      OR (
        public.current_app_role() = 'expert'
        AND (
          NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = (SELECT auth.uid())
              AND COALESCE(p.is_disciplinary_committee,false) = true
          )
          OR category = 'committee'
        )
      )
    )
  );

DROP POLICY IF EXISTS staff_update_archive_documents ON public.archive_documents;
CREATE POLICY staff_update_archive_documents ON public.archive_documents
  FOR UPDATE TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND COALESCE(p.is_disciplinary_committee,false) = true
        )
        OR category = 'committee'
      )
    )
  )
  WITH CHECK (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND COALESCE(p.is_disciplinary_committee,false) = true
        )
        OR category = 'committee'
      )
    )
  );

DROP POLICY IF EXISTS staff_delete_archive_documents ON public.archive_documents;
CREATE POLICY staff_delete_archive_documents ON public.archive_documents
  FOR DELETE TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = (SELECT auth.uid())
            AND COALESCE(p.is_disciplinary_committee,false) = true
        )
        OR category = 'committee'
      )
    )
  );

-- Storage paths are category-prefixed (e.g. committee/<uuid>.pdf), so enforce
-- the same committee-only boundary on the underlying objects, not only on UI rows.
DROP POLICY IF EXISTS staff_read_archive_files ON storage.objects;
CREATE POLICY staff_read_archive_files ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'archive-documents'
    AND (
      public.current_app_role() IN ('manager','admin')
      OR (
        public.current_app_role() = 'expert'
        AND (
          NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = (SELECT auth.uid())
              AND COALESCE(p.is_disciplinary_committee,false) = true
          )
          OR (storage.foldername(name))[1] = 'committee'
        )
      )
    )
  );

DROP POLICY IF EXISTS staff_upload_archive_files ON storage.objects;
CREATE POLICY staff_upload_archive_files ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'archive-documents'
    AND (
      public.current_app_role() IN ('manager','admin')
      OR (
        public.current_app_role() = 'expert'
        AND (
          NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = (SELECT auth.uid())
              AND COALESCE(p.is_disciplinary_committee,false) = true
          )
          OR (storage.foldername(name))[1] = 'committee'
        )
      )
    )
  );

DROP POLICY IF EXISTS staff_delete_archive_files ON storage.objects;
CREATE POLICY staff_delete_archive_files ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'archive-documents'
    AND (
      public.current_app_role() IN ('manager','admin')
      OR (
        public.current_app_role() = 'expert'
        AND (
          NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = (SELECT auth.uid())
              AND COALESCE(p.is_disciplinary_committee,false) = true
          )
          OR (storage.foldername(name))[1] = 'committee'
        )
      )
    )
  );
