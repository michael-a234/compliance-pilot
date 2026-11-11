begin;

create table private.s3_scan_leases (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  scan_id uuid not null,
  actor_id uuid not null,
  connection_revision uuid not null,
  expires_at timestamptz not null
);
alter table private.s3_scan_leases enable row level security;
revoke all on private.s3_scan_leases from public, anon, authenticated, service_role;

create function private.require_s3_scan_access(p_actor uuid, p_organization uuid, p_revision uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  account text;
begin
  perform 1 from public.organization_members
    where organization_id = p_organization and user_id = p_actor and role in ('owner', 'admin')
    for share;
  if not found then raise insufficient_privilege using message = 'S3 scan requires organization administration'; end if;
  select account_id into account from public.aws_connections
    where organization_id = p_organization and revision = p_revision and status = 'connected'
    for share;
  if not found then raise insufficient_privilege using message = 'AWS connection has changed'; end if;
  return account;
end;
$$;
revoke all on function private.require_s3_scan_access(uuid, uuid, uuid) from public, anon, authenticated, service_role;

create function public.begin_s3_scan(p_actor uuid, p_organization uuid, p_revision uuid, p_scan uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_s3_scan_access(p_actor, p_organization, p_revision);
  insert into private.s3_scan_leases (organization_id, scan_id, actor_id, connection_revision, expires_at)
    values (p_organization, p_scan, p_actor, p_revision, clock_timestamp() + interval '60 seconds')
    on conflict (organization_id) do update set
      scan_id = excluded.scan_id, actor_id = excluded.actor_id,
      connection_revision = excluded.connection_revision, expires_at = excluded.expires_at
    where private.s3_scan_leases.expires_at <= clock_timestamp();
  return found;
end;
$$;

create function public.publish_s3_scan(
  p_actor uuid, p_organization uuid, p_revision uuid, p_scan uuid, p_result jsonb
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  account text;
  framework uuid;
begin
  account := private.require_s3_scan_access(p_actor, p_organization, p_revision);
  perform 1 from private.s3_scan_leases
    where organization_id = p_organization and scan_id = p_scan
      and actor_id = p_actor and connection_revision = p_revision
    for update;
  if not found then return false; end if;

  if exists (select 1 from public.automated_assessment_scans
    where organization_id = p_organization and assessment_id = p_scan) then return true; end if;
  if not exists (select 1 from private.s3_scan_leases
    where organization_id = p_organization and expires_at > clock_timestamp()) then return false; end if;

  if p_result is null
    or octet_length(p_result::text) > 196608
    or p_result #>> '{evidence,scanId}' is distinct from p_scan::text
    or p_result #>> '{evidence,organizationId}' is distinct from p_organization::text
    or p_result #>> '{evidence,awsAccountId}' is distinct from account
    or coalesce(p_result->>'status', '') not in ('passed', 'failed', 'unable_to_verify')
    or (p_result->>'status' = 'passed' and (
      p_result #>> '{evaluation,incomplete}' is distinct from 'false'
      or p_result #>> '{evidence,inventory,state}' is distinct from 'complete'
    )) then
    raise check_violation using message = 'Invalid S3 scan result';
  end if;

  select id into strict framework from public.frameworks where code = 'SOC2-SECURITY';
  insert into public.assessments (id, organization_id, framework_id, name, status, completed_at, created_by)
    values (p_scan, p_organization, framework, 'Automated S3 public access check', 'complete', now(), p_actor);
  insert into public.automated_assessment_scans (organization_id, assessment_id, completed_at, results)
    values (p_organization, p_scan, now(), jsonb_build_object('s3_public_access', p_result));
  return true;
end;
$$;

revoke all on function public.begin_s3_scan(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.publish_s3_scan(uuid, uuid, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.begin_s3_scan(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.publish_s3_scan(uuid, uuid, uuid, uuid, jsonb) to service_role;

commit;

