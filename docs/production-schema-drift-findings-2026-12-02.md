# Production schema drift findings — 2026-12-02

## Scope and safety

This is a metadata-only, read-only inspection of Supabase project `xrhzsafezpwdztjytkob` (PostgreSQL 17). No application rows were edited, no SQL DDL was run, no migration was applied, and no deployment or merge was performed.

A full verified backup has **not** been produced. Do not apply migrations to production until the database, Storage object bytes, relevant Auth/configuration, and a restore test are covered and the owner explicitly approves the change.

## Live production baseline

- Supabase project status: `ACTIVE_HEALTHY`.
- Recorded latest migration version: `20261130050401` (`letter_minute_templates`).
- Public schema inventory: 27 base tables, 90 RLS policies, 18 non-internal triggers, 30 public functions, 0 views.
- Existing production records and operational workflows are not part of this metadata report; counts are not a substitute for a backup.

## Confirmed missing application schema

The following 14 tables expected by migrations present on the inspected fix branch were queried directly in `information_schema.tables` and were **absent** in production:

- `citizen_service_surveys`
- `daily_information_settings`
- `daily_information_sources`
- `driver_appointment_events`
- `driver_appointment_slots`
- `driver_appointments`
- `driver_service_request_events`
- `driver_service_requests`
- `inspection_mission_events`
- `inspection_missions`
- `organization_announcements`
- `permit_renewal_letters`
- `taxi_line_stations`
- `taxi_lines`

The live `licenses` table still has only the legacy columns (`id, kind, number, owner, issued_on, expires_on, status, notes, created_at, driver_id, file_path`). It does not contain the official permit workflow fields defined by `20261130120000_official_taxi_permit_workflow.sql`, including `permit_status`, vehicle/driver identity snapshots, approval/rejection/void metadata, and `workflow_history`.

The live `driver_messages` table has only `id, sender_id, recipient_driver_id, body, created_at`; it does not contain the official-letter delivery fields defined by `20261202100000_daily_information_and_driver_official_letters.sql` (message type, linked letter, letter snapshot, and attachments).

## Migration history comparison

The production migration history stops at `20261130050401`. The repository branch contains later migrations beginning with `20261130120000_official_taxi_permit_workflow.sql`, followed by the December 1 workflow/table migrations and December 2 daily-information and news-source migrations.

This is a material schema gap, not just a missing news-source feature. The repository migration replay used by CI is a historical reconstruction from repository migrations; it is not an exact snapshot of production's live schema or its migration history. Passing that replay cannot establish production upgrade safety.

## Release blockers and next safe steps

1. Preserve a full backup: database roles/schema/data, all private Storage object bytes, and relevant Auth/project configuration. Verify checksums and perform a restore test in an isolated project.
2. Reconcile the live database migration ledger against repository migration files and inspect all differences in columns, constraints, indexes, grants, RLS policies, functions, and triggers.
3. Build and test a production-specific forward migration plan. Do not assume replaying every repository migration from scratch is safe: production's migration ledger uses a historical version mapping and its live schema has already diverged.
4. Test the plan against a restored copy before requesting approval for any production DDL.
5. Keep PRs draft/unmerged and do not deploy until the backup and restore gate is satisfied.

## Verification method

The inspection used Supabase's migration inventory, public table/column metadata, RLS policy/trigger/function/view catalogs, and existence checks for the named tables. It intentionally did not query personal or operational record contents.
