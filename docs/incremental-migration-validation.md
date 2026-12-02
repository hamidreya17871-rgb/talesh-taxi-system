# Incremental migration validation

The CI workflow runs two independent checks against an isolated local Supabase/Postgres instance:

1. A fresh-install reset applies the repository migrations from an empty local database.
2. An upgrade replay reconstructs the repository migration history through `20261130050401`, then applies subsequent repository migrations incrementally.

This validates migration ordering and compatibility against the schema reconstructed from the repository's migration files. It is **not** a byte-for-byte copy of the live production schema, and it does not prove that production's migration history is complete or that a production migration is safe.

Before any production migration or release:

- Reconcile the live production schema and migration history against the repository.
- Create and verify a restorable database backup.
- Back up the bytes of every private Storage object, not just object names.
- Preserve the required Auth users/configuration and project settings.
- Perform a restore test in an isolated project.
- Obtain explicit approval before applying production changes.

The CI workflow must never link to or mutate the production Supabase project.
