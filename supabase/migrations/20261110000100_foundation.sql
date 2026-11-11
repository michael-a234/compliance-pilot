begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  industry text,
  employee_count integer check (employee_count >= 0),
  assessment_scope text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_by_user on public.organization_members (user_id, organization_id);

create table public.frameworks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table public.controls (
  id uuid primary key default gen_random_uuid(),
  framework_id uuid not null references public.frameworks(id),
  code text not null,
  criterion text not null,
  title text not null,
  description text not null,
  created_at timestamptz not null default now(),
  unique (framework_id, code),
  unique (framework_id, id)
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  framework_id uuid not null references public.frameworks(id),
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'in_progress', 'complete')),
  completed_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, id, framework_id)
);

create table public.assessment_findings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  assessment_id uuid not null,
  framework_id uuid not null,
  control_id uuid not null,
  status text not null default 'not_assessed'
    check (status in ('not_assessed', 'implemented', 'partial', 'missing', 'not_applicable')),
  notes text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, assessment_id, framework_id)
    references public.assessments(organization_id, id, framework_id) on delete cascade,
  foreign key (framework_id, control_id) references public.controls(framework_id, id),
  unique (organization_id, assessment_id, control_id),
  unique (organization_id, id)
);
create index findings_by_control on public.assessment_findings (framework_id, control_id);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  finding_id uuid,
  name text not null,
  storage_path text not null unique,
  mime_type text,
  size_bytes bigint check (size_bytes >= 0),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, finding_id) references public.assessment_findings(organization_id, id)
    on delete set null (finding_id),
  check (split_part(storage_path, '/', 1) = organization_id::text and split_part(storage_path, '/', 2) <> '')
);
create index evidence_by_finding on public.evidence (organization_id, finding_id);

create table public.policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  body text not null default '',
  version integer not null default 1 check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, title, version)
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  service text,
  criticality text not null default 'medium' check (criticality in ('low', 'medium', 'high', 'critical')),
  review_status text not null default 'pending' check (review_status in ('pending', 'reviewed', 'review_due')),
  next_review_on date,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.risks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid,
  title text not null,
  description text,
  owner_label text,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'accepted', 'closed')),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, vendor_id) references public.vendors(organization_id, id)
    on delete set null (vendor_id),
  unique (organization_id, id)
);
create index risks_by_vendor on public.risks (organization_id, vendor_id);
create index risks_by_status on public.risks (organization_id, status);

create table public.remediation_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  finding_id uuid,
  risk_id uuid,
  title text not null,
  description text,
  assignee_label text,
  status text not null default 'open' check (status in ('open', 'in_progress', 'complete', 'cancelled')),
  due_on date,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, finding_id) references public.assessment_findings(organization_id, id)
    on delete set null (finding_id),
  foreign key (organization_id, risk_id) references public.risks(organization_id, id)
    on delete set null (risk_id)
);
create index tasks_by_status_due on public.remediation_tasks (organization_id, status, due_on);
create index tasks_by_finding on public.remediation_tasks (organization_id, finding_id);
create index tasks_by_risk on public.remediation_tasks (organization_id, risk_id);

create table public.subscriptions (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan text not null default 'free',
  status text not null default 'inactive',
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function private.can_access_organization(target uuid, write_access boolean default false)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = target and user_id = (select auth.uid())
      and (not write_access or role in ('owner', 'admin', 'member'))
  );
$$;
revoke all on function private.can_access_organization(uuid, boolean) from public;
grant execute on function private.can_access_organization(uuid, boolean) to authenticated;

create function private.can_access_storage(folder text, write_access boolean default false)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case when folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.can_access_organization(folder::uuid, write_access) else false end;
$$;
revoke all on function private.can_access_storage(text, boolean) from public;
grant execute on function private.can_access_storage(text, boolean) to authenticated;

create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.create_profile() from public;
create trigger compliancepilot_create_profile after insert on auth.users
  for each row execute function private.create_profile();

insert into public.profiles (id) select id from auth.users on conflict (id) do nothing;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'organizations', 'organization_members', 'frameworks', 'controls', 'assessments',
    'assessment_findings', 'evidence', 'policies', 'risks', 'vendors', 'remediation_tasks', 'subscriptions'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
    if table_name not in ('organization_members', 'frameworks', 'controls') then
      execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', table_name);
    end if;
  end loop;

  foreach table_name in array array[
    'assessments', 'assessment_findings', 'evidence', 'policies', 'risks', 'vendors', 'remediation_tasks'
  ] loop
    execute format('create policy read_organization_records on public.%I for select to authenticated using (private.can_access_organization(organization_id))', table_name);
    execute format('create policy create_organization_records on public.%I for insert to authenticated with check (private.can_access_organization(organization_id, true) and created_by = (select auth.uid()))', table_name);
    execute format('create policy update_organization_records on public.%I for update to authenticated using (private.can_access_organization(organization_id, true)) with check (private.can_access_organization(organization_id, true))', table_name);
    execute format('create policy delete_organization_records on public.%I for delete to authenticated using (private.can_access_organization(organization_id, true))', table_name);
  end loop;
end;
$$;

create policy read_own_profile on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy update_own_profile on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant update (full_name) on public.profiles to authenticated;

create policy read_organizations on public.organizations for select to authenticated
  using (private.can_access_organization(id));
create policy read_members on public.organization_members for select to authenticated
  using (private.can_access_organization(organization_id));
create policy read_framework_catalog on public.frameworks for select to authenticated using (true);
create policy read_control_catalog on public.controls for select to authenticated using (true);
create policy read_subscriptions on public.subscriptions for select to authenticated
  using (private.can_access_organization(organization_id));

-- Column grants preserve organization, record IDs, and attribution on customer updates.
grant insert (organization_id, framework_id, name, status, completed_at), update (name, status, completed_at), delete
  on public.assessments to authenticated;
grant insert (organization_id, assessment_id, framework_id, control_id, status, notes), update (status, notes), delete
  on public.assessment_findings to authenticated;
grant insert (organization_id, finding_id, name, storage_path, mime_type, size_bytes), update (finding_id, name), delete
  on public.evidence to authenticated;
grant insert (organization_id, title, body, version, status), update (title, body, version, status), delete
  on public.policies to authenticated;
grant insert (organization_id, vendor_id, title, description, owner_label, severity, status),
  update (vendor_id, title, description, owner_label, severity, status), delete on public.risks to authenticated;
grant insert (organization_id, name, service, criticality, review_status, next_review_on),
  update (name, service, criticality, review_status, next_review_on), delete on public.vendors to authenticated;
grant insert (organization_id, finding_id, risk_id, title, description, assignee_label, status, due_on),
  update (finding_id, risk_id, title, description, assignee_label, status, due_on), delete
  on public.remediation_tasks to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('compliance-evidence', 'compliance-evidence', false, 26214400);

create policy read_organization_evidence on storage.objects for select to authenticated using (
  bucket_id = 'compliance-evidence' and private.can_access_storage((storage.foldername(name))[1])
);
create policy upload_organization_evidence on storage.objects for insert to authenticated with check (
  bucket_id = 'compliance-evidence' and private.can_access_storage((storage.foldername(name))[1], true)
);
create policy delete_organization_evidence on storage.objects for delete to authenticated using (
  bucket_id = 'compliance-evidence' and private.can_access_storage((storage.foldername(name))[1], true)
);

commit;
