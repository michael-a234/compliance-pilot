begin;

alter table public.organizations
  add column headquarters text check (char_length(headquarters) <= 200),
  add column description text check (char_length(description) <= 2000),
  add column security_contact text check (char_length(security_contact) <= 254);

grant update (name, website, industry, employee_count, assessment_scope, headquarters, description, security_contact)
on public.organizations to authenticated;

create policy organization_admins_update_profile on public.organizations for update to authenticated
using (exists (
  select 1 from public.organization_members m where m.organization_id = organizations.id
  and m.user_id = (select auth.uid()) and m.role in ('owner', 'admin')
))
with check (exists (
  select 1 from public.organization_members m where m.organization_id = organizations.id
  and m.user_id = (select auth.uid()) and m.role in ('owner', 'admin')
));

commit;
