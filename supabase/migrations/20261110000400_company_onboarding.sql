begin;
alter table public.organizations add column website text
  check (website is null or (length(website) <= 2048 and website ~ '^https?://[^[:space:]]+$'));

create function public.create_company_workspace(p_name text, p_website text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  organization uuid;
  company_name text := btrim(p_name);
  company_website text := nullif(btrim(p_website), '');
begin
  if actor is null then raise insufficient_privilege; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 0));
  select organization_id into organization from public.organization_members
    where user_id = actor order by created_at, organization_id limit 1;
  if found then return organization; end if;
  if company_name is null or length(company_name) not between 1 and 120 then
    raise invalid_parameter_value using message = 'Invalid company name';
  end if;
  organization := gen_random_uuid();
  insert into public.organizations (id, name, slug, website, created_by)
    values (organization, company_name, 'company-' || organization::text, company_website, actor);
  insert into public.organization_members (organization_id, user_id, role)
    values (organization, actor, 'owner');
  return organization;
end;
$$;
revoke all on function public.create_company_workspace(text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_company_workspace(text, text) to authenticated;
commit;
