begin;

-- A completed scan is published atomically by the backend. Customer roles can only read it.
create table public.automated_assessment_scans (
  organization_id uuid not null,
  assessment_id uuid not null,
  completed_at timestamptz not null,
  results jsonb not null check (jsonb_typeof(results) = 'object' and results <> '{}'::jsonb),
  primary key (organization_id, assessment_id),
  foreign key (organization_id, assessment_id)
    references public.assessments(organization_id, id) on delete restrict
);

create index automated_scans_latest on public.automated_assessment_scans
  (organization_id, completed_at desc, assessment_id desc);
alter table public.automated_assessment_scans enable row level security;
revoke all on public.automated_assessment_scans from public, anon, authenticated, service_role;
grant select on public.automated_assessment_scans to authenticated;
grant select, insert on public.automated_assessment_scans to service_role;
create policy read_organization_scans on public.automated_assessment_scans
  for select to authenticated using (private.can_access_organization(organization_id));

-- Members may see connection health. Role ARN, account ID and revision remain admin-only.
create function public.assessment_aws_status(p_organization uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case when private.can_access_organization(p_organization) then
    coalesce((select status from public.aws_connections where organization_id = p_organization), 'not_connected')
  end;
$$;
revoke all on function public.assessment_aws_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.assessment_aws_status(uuid) to authenticated;

commit;
