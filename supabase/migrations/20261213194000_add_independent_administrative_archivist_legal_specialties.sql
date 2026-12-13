alter table public.profiles
  add column if not exists is_administrative_affairs boolean not null default false,
  add column if not exists is_archivist boolean not null default false,
  add column if not exists is_legal_expert boolean not null default false;

comment on column public.profiles.is_administrative_affairs is 'Administrative affairs specialist access; independent from base expert role.';
comment on column public.profiles.is_archivist is 'Archive specialist access; independent from base expert role.';
comment on column public.profiles.is_legal_expert is 'Legal specialist access; read-only correspondence access.';
