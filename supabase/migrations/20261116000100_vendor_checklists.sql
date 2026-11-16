begin;

create table public.vendor_checklist_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  vendor_id uuid not null,
  item_key text not null,
  label text not null,
  kind text not null check (kind in ('information', 'document')),
  required boolean not null default true,
  details text not null default '' check (char_length(details) <= 2000),
  due_on date,
  expires_on date,
  storage_path text,
  file_name text,
  unique (organization_id, vendor_id, item_key),
  foreign key (organization_id, vendor_id) references public.vendors(organization_id, id) on delete cascade,
  check ((storage_path is null and file_name is null) or (
    storage_path is not null and file_name is not null and kind = 'document'
    and storage_path ~ ('^' || organization_id::text || '/vendors/' || vendor_id::text || '/' || id::text || '/[0-9a-f-]+$')
  ))
);

alter table public.vendor_checklist_items enable row level security;
revoke all on public.vendor_checklist_items from public, anon, authenticated;
grant select on public.vendor_checklist_items to authenticated;
grant update (required, details, due_on, expires_on, storage_path, file_name) on public.vendor_checklist_items to authenticated;
create policy vendor_checklist_read on public.vendor_checklist_items for select to authenticated
using (private.can_access_organization(organization_id));
create policy vendor_checklist_update on public.vendor_checklist_items for update to authenticated
using (private.can_access_organization(organization_id, true))
with check (private.can_access_organization(organization_id, true));

create function private.seed_vendor_checklist(org uuid, vendor uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.vendor_checklist_items (organization_id, vendor_id, item_key, label, kind, required)
  values
    (org, vendor, 'service_scope', 'Service scope and business owner', 'information', true),
    (org, vendor, 'data_access', 'Data handled and systems accessed', 'information', true),
    (org, vendor, 'security_contact', 'Security and incident contact', 'information', true),
    (org, vendor, 'soc2_report', 'SOC 2 report or equivalent security evidence', 'document', true),
    (org, vendor, 'dpa', 'Data processing agreement', 'document', false),
    (org, vendor, 'bridge_letter', 'SOC 2 bridge letter', 'document', false)
  on conflict (organization_id, vendor_id, item_key) do nothing;
$$;
revoke all on function private.seed_vendor_checklist(uuid, uuid) from public, anon, authenticated;

create function private.initialize_vendor_checklist()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_vendor_checklist(new.organization_id, new.id);
  return new;
end;
$$;
revoke all on function private.initialize_vendor_checklist() from public, anon, authenticated;
create trigger initialize_vendor_checklist after insert on public.vendors
for each row execute function private.initialize_vendor_checklist();

do $$
begin
  perform private.seed_vendor_checklist(organization_id, id) from public.vendors;
end;
$$;
commit;
