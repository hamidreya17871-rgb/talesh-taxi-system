# Production schema drift audit — 2026-12-02

Project: `xrhzsafezpwdztjytkob` (Talesh Taxi), region `eu-west-1`.

## Scope and method

This is a read-only snapshot using Supabase project metadata, the migration listing, `list_tables`, and targeted `information_schema` queries. No SQL writes, DDL, migrations, data updates, or deployments were performed.

## Project state

- Supabase reports `ACTIVE_HEALTHY`.
- PostgreSQL engine: 17.
- The production migration history currently ends at version `20261130050401` (`letter_minute_templates`).

## Confirmed schema gaps

- `public.daily_information_settings`: absent.
- `public.daily_information_sources`: absent.
- `public.licenses`: the live table has the legacy columns `id, kind, number, owner, issued_on, expires_on, status, notes, created_at, driver_id, file_path`. The permit-workflow columns expected by the current application branch, including `permit_status` and decision/workflow history fields, are absent.
- `public.driver_messages`: the live table currently has `id, sender_id, recipient_driver_id, body, created_at`; the official-driver-letter metadata columns expected by the newer application workflow are absent.

The two missing daily-information tables and the two legacy table shapes mean the branch's newer features are not ready to be enabled against the current production schema.

## Safety decision

Do not apply the branch migrations to production yet. In particular, do not treat a successful local migration replay as proof that production is aligned: the local replay reconstructs the repository's migration-defined history, whereas the live schema has the gaps listed above.

Before any production migration:
1. Reconcile all live tables, columns, constraints, indexes, functions, triggers, grants, and RLS policies against the repository's intended schema.
2. Identify why the live migration history and live schema differ, including any manual SQL or migrations that were applied outside the repository.
3. Produce a complete restorable backup of the database, Auth configuration/users as required, and the actual bytes of every private Storage object.
4. Restore that backup to an isolated project and verify application-level data integrity.
5. Obtain explicit user approval for a specific production migration plan.

## Data preservation

No production rows were read beyond the table row-count metadata returned by the schema listing. No user, driver, vehicle, permit, letter, or workflow records were modified.
