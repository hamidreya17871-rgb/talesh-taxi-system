ALTER TABLE public.driver_requests
  ADD COLUMN IF NOT EXISTS request_kind text NOT NULL DEFAULT 'request';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.driver_requests'::regclass
      AND conname = 'driver_requests_request_kind_check'
  ) THEN
    ALTER TABLE public.driver_requests
      ADD CONSTRAINT driver_requests_request_kind_check
      CHECK (request_kind IN ('letter', 'request'));
  END IF;
END
$$;

COMMENT ON COLUMN public.driver_requests.request_kind IS
  'Distinguishes a driver letter addressed to the organization from an administrative request.';
