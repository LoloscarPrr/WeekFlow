# WeekFlow 0.5.45 — WF-DATA-001A local integrity

Candidate; not a released APK.

- Lazy open of canonical weekflow.db; existing schema version 1, keys, package ID and signing unchanged.
- Distinguish missing rows from malformed JSON; prevent overwrite/delete of malformed existing rows, including batch mutations. Migration SQL and version update are transactional; unsupported newer schema is rejected on initialization.
- Root checks JSON readability before showing the normal screens and on normal post-onboarding foreground reminder refresh. A local failure screen offers a recheck and warns against uninstall/clear storage. No automatic repair or data upload. Existing OS reminders are not cancelled by this change.
- Tests exercise production store with a fake transactional database, malformed/empty JSON, missing rows, failed batch and migration rollback, and newer schema. UI wiring is checked structurally, not by device simulation.
- Limits: detects syntactically unreadable JSON, not all semantic corruption, SQLite page damage or runtime I/O failures. Does not implement export, restore, encryption, cloud sync or a general runtime error boundary. Existing valid JSON is not transformed by this check.
- Existing retention policy includes Move history limited to 30 sessions and Food history to 14 days; no retention changes in this PR. Review scope and privacy before extending history and backup formats.
- Gates before merge: Quality/typecheck, full regressions, Android Metro, security inventory. Before claiming release: signed Android artifact, upgrade from 0.5.44 with real data, fresh install, simulated corruption with no overwrite, foreground and retry behavior, rollback, small screen accessibility, startup performance. No physical results claimed.
- Next: WF-DATA-001B versioned user-controlled export/restore with explicit confirmation, validation, rollback and sensitive-field exclusions. No cloud service without separate approval. Architecture 360 untouched.
