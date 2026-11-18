# Workspace workflow verification

The policy generation action now relies on the database default to set the authenticated creator. The previous action sent the creator column explicitly even though customers have no insert grant for that column. The correction preserves existing attribution and organization policies. Effective dates receive calendar validation before draft generation.

Run `npm run test:workspaces` to verify the deployed workspace. For a local app, set `WORKSPACE_TEST_BASE_URL=http://localhost:3187`. The test requires the linked Supabase project, public app configuration, and authenticated Supabase CLI access to the server key. It provisions disposable accounts and organizations, then removes their database records and uploaded fixture evidence. It leaves customer workspaces untouched.

The 20 checks cover generation of all eight policy templates, creator attribution, policy editing and approval, checklist templates, risk run persistence, viewer restrictions, foreign organization isolation, AWS assessment access, vendor checklist creation, private upload and download, expiry labels, and replacement cleanup. The suite leaves Northstar AWS scan initiation to the workspace owner.
