begin;

drop policy create_organization_records on public.policies;
drop policy update_organization_records on public.policies;
drop policy delete_organization_records on public.policies;

create policy owners_create_policy_drafts on public.policies for insert to authenticated
with check (
  created_by = (select auth.uid()) and status = 'draft' and exists (
    select 1 from public.organization_members m
    where m.organization_id = policies.organization_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  )
);

create policy owners_review_policy_drafts on public.policies for update to authenticated
using (status = 'draft' and exists (
  select 1 from public.organization_members m
  where m.organization_id = policies.organization_id and m.user_id = (select auth.uid()) and m.role = 'owner'
))
with check (status in ('draft', 'approved') and exists (
  select 1 from public.organization_members m
  where m.organization_id = policies.organization_id and m.user_id = (select auth.uid()) and m.role = 'owner'
));

commit;
