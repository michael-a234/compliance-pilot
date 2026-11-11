begin;

insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000003');
insert into public.organizations(id, name, slug) values
  ('10000000-0000-4000-8000-000000000001', 'Fixture A', 's3-fixture-a'),
  ('10000000-0000-4000-8000-000000000002', 'Fixture B', 's3-fixture-b');
insert into public.organization_members(organization_id,user_id,role) values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','owner'),
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','viewer'),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','admin');
insert into public.aws_connections(organization_id,role_arn,status,revision)
values ('10000000-0000-4000-8000-000000000001','arn:aws:iam::123456789012:role/Fixture','connected','20000000-0000-4000-8000-000000000001');
insert into public.assessments(id, organization_id, framework_id, name)
select '30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',id,'Historical fixture'
from public.frameworks where code='SOC2-SECURITY';
insert into public.assessment_findings(organization_id,assessment_id,framework_id,control_id,status,notes)
select '10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',framework_id,id,'implemented','Keep this manual review'
from public.controls where code='SEC-05';

set local role service_role;
do $test$
declare
  owner_id constant uuid := '00000000-0000-4000-8000-000000000001';
  viewer_id constant uuid := '00000000-0000-4000-8000-000000000002';
  foreign_admin constant uuid := '00000000-0000-4000-8000-000000000003';
  org constant uuid := '10000000-0000-4000-8000-000000000001';
  rev constant uuid := '20000000-0000-4000-8000-000000000001';
  scan constant uuid := '30000000-0000-4000-8000-000000000002';
  evidence jsonb := jsonb_build_object(
    'status','unable_to_verify', 'evidence',jsonb_build_object('scanId',scan,'organizationId',org,
      'awsAccountId','123456789012','inventory',jsonb_build_object('state','partial')),
    'evaluation',jsonb_build_object('incomplete',true));
begin
  begin
    perform public.begin_s3_scan(viewer_id,org,rev,scan);
    raise exception 'Viewer scan allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.begin_s3_scan(foreign_admin,org,rev,scan);
    raise exception 'Foreign scan allowed';
  exception when insufficient_privilege then null; end;
  if not public.begin_s3_scan(owner_id,org,rev,scan) then raise exception 'Owner scan rejected'; end if;
  if public.begin_s3_scan(owner_id,org,rev,gen_random_uuid()) then raise exception 'Concurrent lease accepted'; end if;
  begin
    perform public.publish_s3_scan(owner_id,org,rev,scan,jsonb_set(evidence,'{status}','"passed"'));
    raise exception 'Incomplete pass accepted';
  exception when check_violation then null; end;
  if not public.publish_s3_scan(owner_id,org,rev,scan,evidence) then raise exception 'Publication failed'; end if;
  if not public.publish_s3_scan(owner_id,org,rev,scan,evidence) then raise exception 'Retry not idempotent'; end if;
end $test$;

reset role;
do $test$
begin
  if not exists (select 1 from public.assessment_findings where status='implemented' and notes='Keep this manual review') then
    raise exception 'Historical finding changed';
  end if;
  if (select count(*) from public.assessments where organization_id='10000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'Assessment publication was not atomic';
  end if;
  if has_table_privilege('authenticated','public.automated_assessment_scans','INSERT,UPDATE,DELETE')
    or has_function_privilege('authenticated','public.publish_s3_scan(uuid,uuid,uuid,uuid,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.begin_s3_scan(uuid,uuid,uuid,uuid)','EXECUTE') then
    raise exception 'Customer mutation privilege';
  end if;
end $test$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
do $test$
begin
  if (select count(*) from public.automated_assessment_scans) <> 1 then raise exception 'Viewer cannot read own scan'; end if;
end $test$;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000003';
do $test$
begin
  if exists (select 1 from public.automated_assessment_scans) then raise exception 'Foreign scan visible'; end if;
end $test$;
reset role;
update public.aws_connections set revision=gen_random_uuid()
  where organization_id='10000000-0000-4000-8000-000000000001';
set local role service_role;
do $test$
begin
  begin
    perform public.publish_s3_scan('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
      '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','{}');
    raise exception 'Changed revision accepted';
  exception when insufficient_privilege then null; end;
end $test$;
rollback;
select 'PASS local S3 publication authorization and historical preservation' as result;
