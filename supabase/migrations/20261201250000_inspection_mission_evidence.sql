-- Private photo/video evidence for assigned field inspection missions.
CREATE TABLE IF NOT EXISTS public.inspection_mission_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id uuid NOT NULL REFERENCES public.inspection_missions(id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  file_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN (
    'image/jpeg','image/png','image/webp',
    'video/mp4','video/webm','video/quicktime'
  )),
  file_size bigint NOT NULL CHECK (
    file_size > 0 AND file_size <= 41943040
    AND (mime_type NOT LIKE 'image/%' OR file_size <= 8388608)
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inspection_mission_evidence_mission_created_idx
  ON public.inspection_mission_evidence(mission_id, created_at);

ALTER TABLE public.inspection_mission_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inspection_mission_evidence FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.inspection_mission_evidence TO authenticated;

DROP POLICY IF EXISTS inspection_mission_evidence_read_assigned ON public.inspection_mission_evidence;
CREATE POLICY inspection_mission_evidence_read_assigned
  ON public.inspection_mission_evidence FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id = mission_id AND m.inspector_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS inspection_mission_evidence_insert_assigned ON public.inspection_mission_evidence;
CREATE POLICY inspection_mission_evidence_insert_assigned
  ON public.inspection_mission_evidence FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id = mission_id
        AND m.status IN ('تخصیص‌یافته','در حال انجام')
        AND (
          (
            m.inspector_user_id = (SELECT auth.uid())
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = (SELECT auth.uid())
                AND p.role = 'expert'
                AND p.is_active = true
                AND p.approval_status = 'approved'
                AND COALESCE(p.is_organization_inspector, false) = true
                AND COALESCE(p.is_disciplinary_committee, false) = false
            )
          )
          OR public.current_app_role() IN ('manager','admin')
        )
    )
    AND file_path LIKE mission_id::text || '/%'
  );

-- Evidence remains private; only authorized mission participants can access it.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'inspection-mission-evidence',
  'inspection-mission-evidence',
  false,
  41943040,
  ARRAY['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 41943040,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS inspection_mission_evidence_storage_read ON storage.objects;
CREATE POLICY inspection_mission_evidence_storage_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'inspection-mission-evidence'
    AND EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id::text = split_part(name, '/', 1)
        AND (
          (
            m.inspector_user_id = (SELECT auth.uid())
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = (SELECT auth.uid())
                AND p.role = 'expert'
                AND p.is_active = true
                AND p.approval_status = 'approved'
                AND COALESCE(p.is_organization_inspector, false) = true
                AND COALESCE(p.is_disciplinary_committee, false) = false
            )
          )
          OR public.current_app_role() IN ('manager','admin')
        )
    )
  );

DROP POLICY IF EXISTS inspection_mission_evidence_storage_insert ON storage.objects;
CREATE POLICY inspection_mission_evidence_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'inspection-mission-evidence'
    AND EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id::text = split_part(name, '/', 1)
        AND m.status IN ('تخصیص‌یافته','در حال انجام')
        AND (
          m.inspector_user_id = (SELECT auth.uid())
          OR public.current_app_role() IN ('manager','admin')
        )
    )
  );

-- Permit cleanup only for an orphaned upload whose metadata row was not created.
-- Once evidence metadata exists, the underlying object is immutable through client access.
DROP POLICY IF EXISTS inspection_mission_evidence_storage_delete_orphan ON storage.objects;
CREATE POLICY inspection_mission_evidence_storage_delete_orphan
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'inspection-mission-evidence'
    AND NOT EXISTS (
      SELECT 1 FROM public.inspection_mission_evidence e
      WHERE e.file_path = name
    )
    AND EXISTS (
      SELECT 1 FROM public.inspection_missions m
      WHERE m.id::text = split_part(name, '/', 1)
        AND m.status IN ('تخصیص‌یافته','در حال انجام')
        AND (
          (
            m.inspector_user_id = (SELECT auth.uid())
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = (SELECT auth.uid())
                AND p.role = 'expert'
                AND p.is_active = true
                AND p.approval_status = 'approved'
                AND COALESCE(p.is_organization_inspector, false) = true
                AND COALESCE(p.is_disciplinary_committee, false) = false
            )
          )
          OR public.current_app_role() IN ('manager','admin')
        )
    )
  );
