/*
  Allow authorized edits to an outgoing letter number after initial automatic assignment.
  New outgoing letters still receive the next sequence value.
*/
CREATE OR REPLACE FUNCTION public.assign_outgoing_letter_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.direction = 'outgoing' THEN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.direction <> 'outgoing') THEN
      NEW.letter_no := nextval('public.outgoing_letter_no_seq'::regclass);
    ELSIF TG_OP = 'UPDATE' AND NEW.letter_no IS DISTINCT FROM OLD.letter_no THEN
      IF NEW.letter_no IS NULL OR NEW.letter_no <= 0 THEN
        RAISE EXCEPTION 'Outgoing letter number must be a positive integer';
      END IF;
      PERFORM setval(
        'public.outgoing_letter_no_seq'::regclass,
        GREATEST((SELECT last_value FROM public.outgoing_letter_no_seq), NEW.letter_no),
        true
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_outgoing_letter_number() FROM PUBLIC, anon, authenticated;
