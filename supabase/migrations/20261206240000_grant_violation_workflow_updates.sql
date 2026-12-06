-- RLS policies only filter row access; authenticated users also need
-- the table-level UPDATE privilege before those policies can be evaluated.
-- UPDATE remains constrained by the existing role-specific RLS policies.
GRANT UPDATE ON public.line_violation_reports TO authenticated;
GRANT UPDATE ON public.line_violation_report_documents TO authenticated;
