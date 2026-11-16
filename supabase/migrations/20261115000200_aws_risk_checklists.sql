begin;

create table public.risk_checklist_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 30),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.risk_checklist_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  template_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, template_id) references public.risk_checklist_templates(organization_id, id)
);

create index risk_checklist_runs_by_org on public.risk_checklist_runs (organization_id, created_at desc);

do $$
declare table_name text;
begin
  foreach table_name in array array['risk_checklist_templates', 'risk_checklist_runs'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('grant select, insert on public.%I to authenticated', table_name);
    execute format('create policy checklist_read on public.%I for select to authenticated using (private.can_access_organization(organization_id))', table_name);
    execute format('create policy checklist_insert on public.%I for insert to authenticated with check (private.can_access_organization(organization_id, true) and created_by = (select auth.uid()))', table_name);
    execute format('create policy checklist_update on public.%I for update to authenticated using (private.can_access_organization(organization_id, true)) with check (private.can_access_organization(organization_id, true))', table_name);
  end loop;
end
$$;

grant update (title, questions, updated_at) on public.risk_checklist_templates to authenticated;
grant update (items, updated_at) on public.risk_checklist_runs to authenticated;

commit;
