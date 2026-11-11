import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "../node_modules/.avero-pg-check/node_modules/@electric-sql/pglite/dist/index.js";

test("AWS migration enforces service-only storage, tenant admin access, and stale write protection", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.organizations (id uuid primary key);
      create table public.organization_members (
        organization_id uuid references public.organizations(id), user_id uuid, role text,
        primary key (organization_id, user_id)
      );
    `);
    const sql = await readFile(new URL("../supabase/migrations/20261110000300_aws_connections.sql", import.meta.url), "utf8");
    await db.exec(sql);
    const admin = "00000000-0000-0000-0000-000000000001";
    const otherAdmin = "00000000-0000-0000-0000-000000000002";
    const member = "00000000-0000-0000-0000-000000000003";
    const viewer = "00000000-0000-0000-0000-000000000004";
    const org = "10000000-0000-0000-0000-000000000001";
    const otherOrg = "10000000-0000-0000-0000-000000000002";
    const arn = "arn:aws:iam::222222222222:role/Evidence";
    await db.query("insert into organizations values ($1), ($2)", [org, otherOrg]);
    await db.query("insert into organization_members values ($1,$2,'admin'), ($3,$4,'owner'), ($1,$5,'member'), ($1,$6,'viewer')",
      [org, admin, otherOrg, otherAdmin, member, viewer]);
    assert.equal((await db.query("select relrowsecurity from pg_class where oid = 'public.aws_connections'::regclass")).rows[0].relrowsecurity, true);
    const read = (actor, organization = org) => db.query("select * from public.read_aws_connection($1,$2)", [actor, organization]);
    const write = async (actor, organization, revision, operation, roleArn = null) =>
      (await db.query("select public.write_aws_connection($1,$2,$3,$4,$5) as changed", [actor, organization, revision, operation, roleArn])).rows[0].changed;
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(db.query("select * from public.aws_connections"), { code: "42501" });
      await assert.rejects(read(admin), { code: "42501" });
      await assert.rejects(write(admin, org, null, "connect", arn), { code: "42501" });
    }
    await db.exec("set role service_role");
    await assert.rejects(db.query("select * from public.aws_connections"), { code: "42501" });
    assert.equal(await write(admin, org, null, "connect", arn), true);
    assert.equal(await write(admin, org, null, "connect", arn), false);
    assert.equal(await write(otherAdmin, otherOrg, null, "connect", "arn:aws:iam::333333333333:role/Other"), true);
    const saved = (await read(admin)).rows[0];
    assert.equal(saved.account_id, "222222222222");
    assert.equal(saved.status, "connected");
    assert.equal((await read(admin, otherOrg)).rows.length, 0);
    for (const actor of [otherAdmin, member, viewer]) {
      assert.equal((await read(actor)).rows.length, 0);
      await assert.rejects(write(actor, org, saved.revision, "disconnect"), { code: "42501" });
      await assert.rejects(write(actor, org, saved.revision, "connect", arn), { code: "42501" });
    }
    assert.equal(await write(admin, org, saved.revision, "failed"), true);
    const failed = (await read(admin)).rows[0];
    assert.equal(failed.status, "failed");
    assert.deepEqual(failed.last_success_at, saved.last_success_at);
    assert.equal(await write(admin, org, saved.revision, "connect", arn), false);
    assert.equal(await write(admin, org, failed.revision, "disconnect"), true);
    assert.equal(await write(admin, org, failed.revision, "connect", arn), false);
    assert.equal((await read(admin)).rows.length, 0);
    assert.equal((await read(otherAdmin, otherOrg)).rows[0].account_id, "333333333333");

    await db.exec("reset role");
    await db.query("update organization_members set role = 'member' where organization_id=$1 and user_id=$2", [org, admin]);
    await db.exec("set role service_role");
    await assert.rejects(write(admin, org, null, "connect", arn), { code: "42501" });
  } finally {
    await db.close();
  }
});
