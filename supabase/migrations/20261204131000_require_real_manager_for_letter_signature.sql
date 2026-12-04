-- Ensure only the active organization manager with a saved signature can approve outgoing letters.
-- System administrators retain administration privileges but cannot sign in the manager's name.

CREATE OR REPLACE FUNCTION public.require_actual_manager_for_outgoing_letter()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_actor_role text;
  v_signature_data text;
  v_manager_signature_change boolean;
  v_manager_dispatch_change boolean;
BEGIN
  IF TG_OP <> 'UPDATE' OR NEW.direction <> 'outgoing' THEN
    RETURN NEW;
  END IF;

  v_manager_signature_change :=
    NEW.manager_signed_by IS DISTINCT FROM OLD.manager_signed_by
    OR NEW.manager_signed_at IS DISTINCT FROM OLD.manager_signed_at
    OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'امضا شده');

  v_manager_dispatch_change :=
    NEW.manager_order_note IS DISTINCT FROM OLD.manager_order_note
    OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
    OR NEW.sent_method IS DISTINCT FROM OLD.sent_method
    OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('صادر شده', 'در انتظار پاسخ', 'مختومه'));

  IF NOT v_manager_signature_change AND NOT v_manager_dispatch_change THEN
    RETURN NEW;
  END IF;

  SELECT p.role, p.signature_data_url
    INTO v_actor_role, v_signature_data
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
    AND p.is_active = true
    AND p.approval_status = 'approved';

  IF NOT FOUND OR v_actor_role IS DISTINCT FROM 'manager' THEN
    RAISE EXCEPTION 'تأیید، امضاء و صدور نامه خروجی فقط توسط حساب فعال مدیر سازمان مجاز است.'
      USING ERRCODE = '42501';
  END IF;

  IF v_manager_signature_change AND (v_signature_data IS NULL OR length(v_signature_data) = 0) THEN
    RAISE EXCEPTION 'برای امضای نامه، ابتدا امضای معتبر مدیر سازمان در حساب کاربری ثبت شود.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.require_actual_manager_for_outgoing_letter() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS letters_a_require_actual_manager ON public.letters;
CREATE TRIGGER letters_a_require_actual_manager
BEFORE UPDATE ON public.letters
FOR EACH ROW
EXECUTE FUNCTION public.require_actual_manager_for_outgoing_letter();
