create or replace function public.save_committee_manager_opinion(
  p_report_id uuid, p_member_name text, p_opinion text, p_vote text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null
     or not (public.current_app_role() in ('manager','admin') or public.is_system_admin()) then
    raise exception 'Only the organization manager or system administrator may record the manager committee opinion';
  end if;

  if length(trim(coalesce(p_member_name,''))) < 2
     or length(trim(coalesce(p_opinion,''))) < 5
     or p_vote not in ('موافق','مخالف','ممتنع') then
    raise exception 'A member name, opinion and valid vote are required';
  end if;

  update public.line_violation_reports
     set committee_manager_member_name = trim(p_member_name),
         committee_manager_opinion = trim(p_opinion),
         committee_manager_vote = p_vote,
         committee_manager_user_id = auth.uid(),
         committee_manager_at = now()
   where id = p_report_id
     and deleted_at is null
     and (status = 'ارجاع به کمیته انضباطی' or public.is_system_admin());

  if not found then
    raise exception 'The case is not available for manager opinion';
  end if;
end;
$function$;

revoke all on function public.save_committee_manager_opinion(uuid,text,text,text) from public, anon;
grant execute on function public.save_committee_manager_opinion(uuid,text,text,text) to authenticated;
