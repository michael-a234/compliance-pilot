begin;

insert into public.frameworks (code, name, description)
values ('SOC2-SECURITY', 'SOC 2 Security', 'Readiness catalog for selected Security Common Criteria.');

insert into public.controls (framework_id, code, criterion, title, description)
select framework.id, control.code, control.criterion, control.title, control.description
from public.frameworks as framework
cross join (values
  ('SEC-01', 'CC1.1', 'Code of conduct', 'Publish a code of conduct and document employee acknowledgement.'),
  ('SEC-02', 'CC2.2', 'Security communications', 'Document how security responsibilities and procedures are communicated internally.'),
  ('SEC-03', 'CC3.2', 'Risk identification', 'Maintain a risk register and record decisions about treating identified risks.'),
  ('SEC-04', 'CC4.1', 'Control monitoring', 'Assign control owners and define a review schedule.'),
  ('SEC-05', 'CC6.1', 'Privileged authentication', 'Require multi-factor authentication for privileged production access.'),
  ('SEC-06', 'CC6.2', 'Account lifecycle', 'Document approvals for provisioning and timely removal of access.'),
  ('SEC-07', 'CC7.2', 'Security monitoring', 'Collect production security events and define alert triage procedures.'),
  ('SEC-08', 'CC8.1', 'Change approvals', 'Record peer review and authorization for production changes.')
) as control(code, criterion, title, description)
where framework.code = 'SOC2-SECURITY';

commit;
