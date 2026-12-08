/*
  Assign sequential numbers to outgoing Secretariat letters only.
  Incoming letters retain their externally assigned number.
*/

CREATE SEQUENCE IF NOT EXISTS public.outgoing_letter_no_seq;

SELECT setval(
  'public.outgoing_letter_no_seq',
  GREATEST(COALESCE((SELECT MAX(letter_no) FROM public.letters WHERE direction = 'outgoing'), 0), 1),
  COALESCE((SELECT MAX(letter_no) FROM public.letters WHERE direction = 'outgoing'), 0) > 0
);

DROP INDEX IF EXISTS public.letters_letter_no_key;
CREATE UNIQUE INDEX IF NOT EXISTS letters_direction_letter_no_key
  ON public.letters (direction, letter_no);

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
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.letter_no := OLD.letter_no;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_outgoing_letter_number() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS assign_outgoing_letter_number_trigger ON public.letters;
CREATE TRIGGER assign_outgoing_letter_number_trigger
  BEFORE INSERT OR UPDATE OF direction, letter_no ON public.letters
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_outgoing_letter_number();
