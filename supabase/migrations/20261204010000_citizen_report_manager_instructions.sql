-- Formal handoff from inspection to management and manager-issued instructions.
ALTER TABLE public.citizen_violation_reports
  ADD COLUMN IF NOT EXISTS manager_instruction text,
  ADD COLUMN IF NOT EXISTS manager_directed_at timestamptz,
  ADD COLUMN IF NOT EXISTS manager_directed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.citizen_violation_reports
  DROP CONSTRAINT IF EXISTS citizen_violation_reports_status_check;

ALTER TABLE public.citizen_violation_reports
  ADD CONSTRAINT citizen_violation_reports_status_check
  CHECK (status = ANY (ARRAY[
    'دریافت‌شده',
    'در حال بررسی',
    'ارجاع به بازرسی',
    'ارسال به مدیر',
    'دستور مدیر صادر شد',
    'رسیدگی شد',
    'مختومه',
    'حذف‌شده'
  ]));

COMMENT ON COLUMN public.citizen_violation_reports.manager_instruction IS
  'Written instruction issued by an authorized manager for inspection follow-up.';
