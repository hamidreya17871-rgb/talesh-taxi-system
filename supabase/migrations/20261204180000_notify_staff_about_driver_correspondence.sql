CREATE OR REPLACE FUNCTION public.notify_staff_about_driver_correspondence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.staff_notifications (user_id, notification_type, title, body)
  SELECT
    p.user_id,
    'driver_correspondence',
    CASE WHEN NEW.request_kind = 'letter'
      THEN 'نامه جدید از راننده'
      ELSE 'درخواست اداری جدید از راننده'
    END,
    'مکاتبه شماره پیگیری ' || NEW.request_no::text ||
      ' با موضوع «' || left(NEW.subject, 160) || '» برای بررسی دبیرخانه ثبت شد.'
  FROM public.profiles p
  WHERE p.is_active = true
    AND p.approval_status = 'approved'
    AND (
      p.role IN ('manager', 'admin')
      OR (p.role = 'expert' AND p.is_secretariat_expert = true)
    );

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_staff_about_driver_correspondence()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_staff_on_driver_correspondence
  ON public.driver_requests;

CREATE TRIGGER notify_staff_on_driver_correspondence
AFTER INSERT ON public.driver_requests
FOR EACH ROW
EXECUTE FUNCTION public.notify_staff_about_driver_correspondence();
