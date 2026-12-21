-- Limit public lost-item tracking to non-sensitive status information.
-- Staff notes and recipient identity/contact details remain staff-only.
drop function if exists public.track_taxi_lost_item(text);

create function public.track_taxi_lost_item(p_receipt_code text)
returns table (
  receipt_code text,
  item_description text,
  status text,
  found_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select
    t.receipt_code,
    t.item_description,
    t.status,
    t.found_at,
    t.delivered_at,
    t.created_at,
    t.updated_at
  from public.taxi_lost_items as t
  where t.receipt_code = upper(btrim(p_receipt_code))
  limit 1;
$$;

revoke all on function public.track_taxi_lost_item(text) from public;
grant execute on function public.track_taxi_lost_item(text) to anon, authenticated;
