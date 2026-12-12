---
name: Supabase schema push safety
description: Protect existing Supabase account and favorite tables during future schema changes.
---

**Rule:** Do not apply a generic Drizzle push without reviewing its proposed changes. This Supabase database contains `profiles` and `favorites` tables that are not modeled in the Drizzle schema; a push can propose deleting those tables and their rows. Prefer a targeted additive SQL migration for unrelated changes.

**Why:** The attempted checkout schema push warned that it would delete existing profile and favorite rows. It stopped at the interactive confirmation, so no data was changed.

**How to apply:** Before any future Drizzle push, inspect the complete plan and stop if it proposes removing unmodeled tables or data. Do not use `--force` to bypass that warning.
