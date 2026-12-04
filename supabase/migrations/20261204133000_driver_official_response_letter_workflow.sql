
ALTER TABLE public.driver_requests
  ADD COLUMN IF NOT EXISTS referred_to uuid REFERENCES public.profiles(user_id),
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES public.profiles(user_id),
  ADD COLUMN IF NOT EXISTS referred_at timestamptz,
  ADD COLUMN IF NOT EXISTS referral_note text,
  ADD COLUMN IF NOT EXISTS response_letter_id uuid REFERENCES public.letters(id);

ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS driver_request_id uuid REFERENCES public.driver_requests(id);

CREATE INDEX IF NOT EXISTS driver_requests_referred_to_idx ON public.driver_requests(referred_to, status);
CREATE INDEX IF NOT EXISTS letters_driver_request_id_idx ON public.letters(driver_request_id) WHERE driver_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.assign_driver_letter_to_expert(
  p_request_id uuid, p_expert_id uuid, p_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_role text; v_is_secretariat boolean; v_is_committee boolean; v_request public.driver_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT role,is_secretariat_expert,is_disciplinary_committee INTO v_role,v_is_secretariat,v_is_committee
  FROM public.profiles WHERE user_id=auth.uid() AND is_active=true AND approval_status='approved';
  IF NOT FOUND OR NOT (v_role IN ('manager','admin') OR (v_role='expert' AND COALESCE(v_is_secretariat,false) AND NOT COALESCE(v_is_committee,false))) THEN
    RAISE EXCEPTION 'فقط مدیر یا کارشناس دبیرخانه مجاز به ارجاع نامه راننده است.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM public.driver_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.request_kind <> 'letter' THEN RAISE EXCEPTION 'نامه راننده پیدا نشد.' USING ERRCODE='23514'; END IF;
  IF v_request.status NOT IN ('pending','in_review') THEN RAISE EXCEPTION 'وضعیت فعلی نامه قابل ارجاع نیست.' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id=p_expert_id AND role='expert' AND is_active=true AND approval_status='approved' AND COALESCE(is_secretariat_expert,false)=true AND COALESCE(is_disciplinary_committee,false)=false) THEN
    RAISE EXCEPTION 'کارشناس فعال دبیرخانه انتخاب نشده است.' USING ERRCODE='23514';
  END IF;
  UPDATE public.driver_requests SET status='in_review', referred_to=p_expert_id, referred_by=auth.uid(),
    referred_at=now(), referral_note=NULLIF(btrim(p_note),''), updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.staff_notifications(user_id,notification_type,title,body)
  VALUES(p_expert_id,'driver_letter_referral','نامه راننده جهت بررسی ارجاع شد',
    'نامه شماره پیگیری '||v_request.request_no||' با موضوع «'||v_request.subject||'» برای بررسی به شما ارجاع شد.');
END;
$$;
REVOKE ALL ON FUNCTION public.assign_driver_letter_to_expert(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_driver_letter_to_expert(uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_driver_official_response_letter(
  p_request_id uuid, p_subject text, p_body text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_role text; v_is_secretariat boolean; v_is_committee boolean; v_request public.driver_requests%ROWTYPE; v_letter_id uuid; v_driver_name text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'دسترسی مجاز نیست.' USING ERRCODE='42501'; END IF;
  SELECT role,is_secretariat_expert,is_disciplinary_committee INTO v_role,v_is_secretariat,v_is_committee
  FROM public.profiles WHERE user_id=auth.uid() AND is_active=true AND approval_status='approved';
  IF NOT FOUND OR NOT (v_role IN ('manager','admin') OR (v_role='expert' AND COALESCE(v_is_secretariat,false) AND NOT COALESCE(v_is_committee,false))) THEN
    RAISE EXCEPTION 'فقط مدیر یا کارشناس دبیرخانه مجاز به تهیه پاسخ رسمی است.' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_request FROM public.driver_requests WHERE id=p_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.request_kind <> 'letter' THEN RAISE EXCEPTION 'نامه راننده پیدا نشد.' USING ERRCODE='23514'; END IF;
  IF v_request.status <> 'in_review' OR (v_request.referred_to IS DISTINCT FROM auth.uid() AND v_role NOT IN ('manager','admin')) THEN
    RAISE EXCEPTION 'ابتدا نامه باید به شما ارجاع شده باشد.' USING ERRCODE='42501';
  END IF;
  IF v_request.response_letter_id IS NOT NULL THEN
    SELECT id INTO v_letter_id FROM public.letters WHERE id=v_request.response_letter_id;
    IF v_letter_id IS NOT NULL THEN RETURN v_letter_id; END IF;
  END IF;
  IF length(btrim(COALESCE(p_subject,'')))<3 OR length(btrim(COALESCE(p_body,'')))<10 THEN
    RAISE EXCEPTION 'موضوع و متن پاسخ رسمی را کامل وارد کنید.' USING ERRCODE='23514';
  END IF;
  SELECT name INTO v_driver_name FROM public.drivers WHERE id=v_request.driver_id;
  INSERT INTO public.letters(direction,subject,body,correspondent,status,created_by,priority,driver_id,driver_request_id)
  VALUES('outgoing','پاسخ رسمی: '||btrim(p_subject),btrim(p_body),COALESCE(v_driver_name,'راننده'), 'ثبت شده',auth.uid(),'normal',v_request.driver_id,p_request_id)
  RETURNING id INTO v_letter_id;
  UPDATE public.driver_requests SET response_letter_id=v_letter_id, updated_at=now() WHERE id=p_request_id;
  INSERT INTO public.staff_notifications(user_id,notification_type,title,body,letter_id)
  SELECT p.user_id,'driver_response_draft','پیش‌نویس پاسخ رسمی آماده امضاء است',
    'پاسخ رسمی نامه راننده با شماره پیگیری '||v_request.request_no||' برای بررسی و امضای نهایی آماده شده است.',v_letter_id
  FROM public.profiles p WHERE p.role='manager' AND p.is_active=true AND p.approval_status='approved';
  RETURN v_letter_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_driver_official_response_letter(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_driver_official_response_letter(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_driver_official_response_to_driver()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  IF NEW.driver_request_id IS NOT NULL
     AND NEW.manager_signed_at IS NOT NULL
     AND NEW.sent_at IS NOT NULL
     AND NEW.status IN ('صادر شده','در انتظار پاسخ','مختومه') THEN
    UPDATE public.driver_requests
    SET status='answered', response=NEW.body,
        responded_by=NEW.manager_signed_by,
        responded_at=NEW.sent_at,
        updated_at=now()
    WHERE id=NEW.driver_request_id AND response_letter_id=NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_driver_official_response_to_driver() FROM PUBLIC;
DROP TRIGGER IF EXISTS publish_driver_official_response_to_driver ON public.letters;
CREATE TRIGGER publish_driver_official_response_to_driver
AFTER INSERT OR UPDATE OF status,manager_signed_at,sent_at ON public.letters
FOR EACH ROW EXECUTE FUNCTION public.publish_driver_official_response_to_driver();
