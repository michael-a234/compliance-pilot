begin;

alter table public.subscriptions add column checkout_started_at timestamptz;

commit;
