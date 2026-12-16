create or replace function public.save_letter_print_layout(p_letter_id uuid, p_layout jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_profiles jsonb;
  v_profile_key text;
  v_layout jsonb;
  v_key text;
  v_item jsonb;
  v_axis text;
  v_id uuid;
begin
  if p_layout is null or jsonb_typeof(p_layout) <> 'object' then
    raise exception 'ساختار تنظیمات چاپ نامعتبر است';
  end if;

  -- Current clients save four independent paper/letterhead profiles.
  -- Keep accepting the legacy flat layout for backward compatibility.
  if p_layout ? 'profiles' then
    if (select count(*) from jsonb_object_keys(p_layout)) <> 1
       or jsonb_typeof(p_layout -> 'profiles') <> 'object' then
      raise exception 'ساختار قالب‌های چاپ نامعتبر است';
    end if;
    v_profiles := p_layout -> 'profiles';
    for v_profile_key, v_layout in select key, value from jsonb_each(v_profiles) loop
      if v_profile_key not in ('a4_letterhead','a4_plain','a5_letterhead','a5_plain')
         or jsonb_typeof(v_layout) <> 'object' then
        raise exception 'قالب چاپ نامعتبر است';
      end if;
      for v_key, v_item in select key, value from jsonb_each(v_layout) loop
        if v_key not in ('number','date','attachment','motto','content')
           or jsonb_typeof(v_item) <> 'object' then
          raise exception 'مختصات عنصر نامعتبر است';
        end if;
        if exists (select 1 from jsonb_object_keys(v_item) as keys(k) where k not in ('x','y')) then
          raise exception 'فقط مختصات افقی و عمودی مجاز است';
        end if;
        for v_axis in select jsonb_object_keys(v_item) loop
          if jsonb_typeof(v_item -> v_axis) <> 'number'
             or (v_item ->> v_axis)::numeric < -30
             or (v_item ->> v_axis)::numeric > 30 then
            raise exception 'مقدار جابه‌جایی باید بین منفی ۳۰ تا مثبت ۳۰ میلی‌متر باشد';
          end if;
        end loop;
      end loop;
    end loop;
  else
    for v_key, v_item in select key, value from jsonb_each(p_layout) loop
      if v_key not in ('number','date','attachment','motto','content')
         or jsonb_typeof(v_item) <> 'object' then
        raise exception 'مختصات عنصر نامعتبر است';
      end if;
      if exists (select 1 from jsonb_object_keys(v_item) as keys(k) where k not in ('x','y')) then
        raise exception 'فقط مختصات افقی و عمودی مجاز است';
      end if;
      for v_axis in select jsonb_object_keys(v_item) loop
        if jsonb_typeof(v_item -> v_axis) <> 'number'
           or (v_item ->> v_axis)::numeric < -30
           or (v_item ->> v_axis)::numeric > 30 then
          raise exception 'مقدار جابه‌جایی باید بین منفی ۳۰ تا مثبت ۳۰ میلی‌متر باشد';
        end if;
      end loop;
    end loop;
  end if;

  update public.letters
     set print_layout = p_layout,
         print_layout_updated_at = now(),
         print_layout_updated_by = auth.uid(),
         updated_at = now()
   where id = p_letter_id and deleted_at is null
   returning id into v_id;

  if v_id is null then
    raise exception 'نامه یافت نشد یا اجازه ویرایش تنظیمات چاپ را ندارید';
  end if;

  insert into public.letter_print_layout_history(letter_id, layout, changed_by)
  values (v_id, p_layout, auth.uid());

  return jsonb_build_object('letter_id', v_id, 'saved', true);
end;
$$;
