-- Reversible archive restoration and explicit document classification.
-- Additive only: existing archive records and files are preserved.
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

ALTER TABLE public.archive_document_audit_log
  DROP CONSTRAINT IF EXISTS archive_document_audit_log_action_check;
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
    v_old := to_jsonb(OLD);
    v_id := (v_old ->> 'id')::uuid;
    v_action := 'permanently_deleted';
  ELSE
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_id := (v_new ->> 'id')::uuid;
    IF TG_TABLE_NAME = 'letters' THEN
      v_action := CASE
        WHEN (v_old ->> 'deleted_at') IS NULL AND (v_new ->> 'deleted_at') IS NOT NULL THEN 'archived'
        ELSE 'updated'
      END;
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

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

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
  IF v_archived_at IS NULL THEN RAISE EXCEPTION 'Document is already active'; END IF;

  UPDATE public.archive_documents
  SET archived_at = NULL, archived_by = NULL
  WHERE id = p_document_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_archive_document(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_archive_document(uuid) TO authenticated;


-- Keep the archive role model consistent for the system administrator.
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

DROP POLICY IF EXISTS staff_archive_archive_documents ON public.archive_documents;
CREATE POLICY staff_archive_archive_documents ON public.archive_documents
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
    archived_at IS NOT NULL
    AND archived_by = (SELECT auth.uid())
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

DROP POLICY IF EXISTS staff_read_archive_files ON storage.objects;
CREATE POLICY staff_read_archive_files ON storage.objects
  FOR SELECT TO authenticated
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
CREATE POLICY staff_upload_archive_files ON storage.objects
  FOR INSERT TO authenticated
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
