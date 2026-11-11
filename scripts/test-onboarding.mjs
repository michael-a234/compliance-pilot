import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "../node_modules/.avero-pg-check/node_modules/@electric-sql/pglite/dist/index.js";

test("onboarding atomically creates a company and owner, scopes membership, and safely retries", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create table organizations (id uuid primary key, name text not null, slug text unique, created_by uuid);
      create table organization_members (
        organization_id uuid not null references organizations(id), user_id uuid not null, role text not null,
        created_at timestamptz default now(), primary key (organization_id, user_id)
      );
      alter table organizations enable row level security;
      alter table organization_members enable row level security;
      grant select on organizations, organization_members to authenticated;
      create policy own_membership on organization_members for select to authenticated using (user_id = auth.uid());
      create policy own_organization on organizations for select to authenticated using (
        exists(select 1 from organization_members m where m.organization_id = organizations.id and m.user_id = auth.uid())
      );
      grant usage on schema auth to authenticated;
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261110000400_company_onboarding.sql", import.meta.url), "utf8"));
    const call = (name, website = null) => db.query("select public.create_company_workspace($1,$2) as id", [name, website]);
    const become = async (id) => {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec("set role authenticated");
    };
    await db.exec("set role anon");
    await assert.rejects(call("Anonymous"), { code: "42501" });
    await become("");
    await assert.rejects(call("No session"), { code: "42501" });

    const owner = "00000000-0000-0000-0000-000000000001";
    const other = "00000000-0000-0000-0000-000000000002";
    await become(owner);
    await assert.rejects(call("   "), { code: "22023" });
    await assert.rejects(call("Invalid website", "javascript:example"), { code: "23514" });
    const created = (await call(" First Company ", "https://example.test/")).rows[0].id;
    assert.equal((await call("Retry")).rows[0].id, created);
    assert.deepEqual((await db.query("select name,website from organizations")).rows, [{ name: "First Company", website: "https://example.test/" }]);
    assert.deepEqual((await db.query("select role from organization_members")).rows, [{ role: "owner" }]);

    await become(other);
    assert.equal((await db.query("select id from organizations")).rows.length, 0);
    await assert.rejects(db.query("insert into organization_members(organization_id,user_id,role) values ($1,$2,'owner')", [created, other]), { code: "42501" });
    const second = (await call("First Company")).rows[0].id;
    assert.notEqual(second, created);

    await db.exec(`
      reset role;
      create function reject_test_membership() returns trigger language plpgsql as $$
      begin raise exception 'fixture membership failure'; end $$;
      create trigger reject_test_membership before insert on organization_members
        for each row execute function reject_test_membership();
    `);
    await become("00000000-0000-0000-0000-000000000003");
    await assert.rejects(call("Rollback Company"), /fixture membership failure/);
    await db.exec("reset role");
    assert.equal((await db.query("select id from organizations")).rows.length, 2);
    assert.equal((await db.query("select user_id from organization_members")).rows.length, 2);
  } finally {
    await db.close();
  }
});
