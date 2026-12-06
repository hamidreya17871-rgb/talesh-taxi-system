CREATE OR REPLACE FUNCTION public.guard_manager_order_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF (
       NEW.settlement_approved_by IS DISTINCT FROM OLD.settlement_approved_by
       OR NEW.settlement_approved_at IS DISTINCT FROM OLD.settlement_approved_at
       OR NEW.settlement_order_note IS DISTINCT FROM OLD.settlement_order_note
       OR NEW.referral_order_by IS DISTINCT FROM OLD.referral_order_by
       OR NEW.referral_order_at IS DISTINCT FROM OLD.referral_order_at
       OR NEW.referral_order_note IS DISTINCT FROM OLD.referral_order_note
       OR NEW.verdict_approved_by IS DISTINCT FROM OLD.verdict_approved_by
       OR NEW.verdict_approved_at IS DISTINCT FROM OLD.verdict_approved_at
       OR NEW.verdict_order_note IS DISTINCT FROM OLD.verdict_order_note
     ) THEN
    IF public.current_app_role() NOT IN ('manager','admin') THEN
      RAISE EXCEPTION 'Only the organization manager or system administrator may write manager order metadata';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Manager order metadata must be written with its approved status transition';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
