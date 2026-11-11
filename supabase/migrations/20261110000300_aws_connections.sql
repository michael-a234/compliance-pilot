begin;

create table public.aws_connections (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  role_arn text not null check (role_arn ~ '^arn:aws:iam::[0-9]{12}:role/[^[:space:]]+$'),
  account_id text generated always as (split_part(role_arn, ':', 5)) stored,
  status text not null check (status in ('connected', 'failed')),
  revision uuid not null default gen_random_uuid(),
  last_checked_at timestamptz not null default now(),
  last_success_at timestamptz not null default now()
);

alter table public.aws_connections enable row level security;
revoke all on public.aws_connections from public, anon, authenticated, service_role;
create function public.read_aws_connection(p_actor uuid, p_organization uuid)
returns table (role_arn text, account_id text, status text, revision uuid, last_success_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select connection.role_arn, connection.account_id, connection.status, connection.revision, connection.last_success_at
    from public.aws_connections connection
    where connection.organization_id = p_organization
      and exists (
        select 1 from public.organization_members
          where organization_id = p_organization and user_id = p_actor and role in ('owner', 'admin')
      );
$$;

revoke all on function public.read_aws_connection(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_aws_connection(uuid, uuid) to service_role;

-- Recheck membership inside the write transaction in case it changed during STS verification.
create function public.write_aws_connection(
  p_actor uuid, p_organization uuid, p_revision uuid, p_operation text, p_role_arn text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.organization_members
    where organization_id = p_organization and user_id = p_actor and role in ('owner', 'admin')
    for share;
  if not found then
    raise insufficient_privilege using message = 'AWS connection administrator access required';
  end if;

  if p_operation = 'disconnect' then
    delete from public.aws_connections
      where organization_id = p_organization and revision = p_revision;
  elsif p_operation = 'failed' then
    update public.aws_connections
      set status = 'failed', last_checked_at = clock_timestamp(), revision = gen_random_uuid()
      where organization_id = p_organization and revision = p_revision;
  elsif p_operation = 'connect' and p_revision is null then
    insert into public.aws_connections (organization_id, role_arn, status)
      values (p_organization, p_role_arn, 'connected')
      on conflict (organization_id) do nothing;
  elsif p_operation = 'connect' then
    update public.aws_connections
      set role_arn = p_role_arn, status = 'connected', revision = gen_random_uuid(),
          last_checked_at = clock_timestamp(), last_success_at = clock_timestamp()
      where organization_id = p_organization and revision = p_revision;
  else
    raise invalid_parameter_value using message = 'Invalid AWS connection operation';
  end if;
  return found;
end;
$$;

revoke all on function public.write_aws_connection(uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.write_aws_connection(uuid, uuid, uuid, text, text) to service_role;

commit;
