create or replace function public.track_taxi_lost_item(p_receipt_code text)
returns table (
  receipt_code text,
  item_description text,
  status text,
  staff_note text,
  found_at timestamptz,
  delivered_at timestamptz,
  delivered_to text,
  delivery_receipt_note text,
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
    t.staff_note,
    t.found_at,
    t.delivered_at,
    t.delivered_to,
    t.delivery_receipt_note,
    t.created_at,
    t.updated_at
  from public.taxi_lost_items as t
  where t.receipt_code = upper(btrim(p_receipt_code))
  limit 1;
$$;

revoke all on function public.track_taxi_lost_item(text) from public;
grant execute on function public.track_taxi_lost_item(text) to anon, authenticated;
