# WF-DATA-001B3C — Wellness restore validation

Status: internal implementation candidate. No app version bump or user-facing restore activation.

- Adds ten allowlisted groups: habits (including Garden categories), Move history/preferences/feedback notes, Food history/pantry/preferences/shopping/prepared meals, and Brain daily energy.
- Key-specific validators reject missing/unknown fields, invalid values, duplicate identifiers and orphan habit completions. Preserve accepted values without silently normalizing them. Conservative limits may reject legacy or noncanonical records; migration and real exported fixtures must be validated before UI release.
- Explicit wellness scope restores only groups present in the backup. Missing groups are not cleared; unrelated data is not touched. All chosen groups use the existing compare-and-swap transaction, private checkpoint and guarded undo. Existing confirmed plans, Move active session/runtime or actual-exit state block this scope. A Monday rollover or intervening guarded edit blocks application.
- Food dates are preserved as local calendar keys; ISO timestamps are checked without assuming the user's current timezone equals the source device timezone. Move notes can refer to sessions that have aged out of retained history. Garden has no independent database to restore in this scope.
- Tests extend the mock-native SQLite regression suite with accepted/rejected examples for each group, partial backup, failed write rollback, dependency guard and undo. No physical-device proof.
- Remaining: day-live-state, confirmed Brain plans, cross-group and time-context rules, checkpoint discard/retention, file-to-confirmation binding, verified external pre-restore backup, notification and runtime/cache reconciliation, privacy/encryption, real Android restore and update testing. No UI write path or full backup recovery claim. No native dependencies, schema, signing, account or Architecture 360 change.
