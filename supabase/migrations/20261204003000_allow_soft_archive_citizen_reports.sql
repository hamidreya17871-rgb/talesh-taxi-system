-- Allow authorized inspection staff to remove public reports from the active inbox
-- without physically deleting evidence or the original submission.
ALTER TABLE public.citizen_violation_reports
  DROP CONSTRAINT IF EXISTS citizen_violation_reports_status_check;

ALTER TABLE public.citizen_violation_reports
  ADD CONSTRAINT citizen_violation_reports_status_check
  CHECK (status = ANY (ARRAY[
    'دریافت‌شده',
    'در حال بررسی',
    'ارجاع به بازرسی',
    'رسیدگی شد',
    'مختومه',
    'حذف‌شده'
  ]));
