# WeekFlow 0.5.47 — WF-DATA-001B3A backup review

Candidate; no released APK claimed.

- Privacy screen adds explicit Review backup file action (Android 11+), sharing the export operation lock.
- Existing DocumentPicker and FileSystem versions; no dependency upgrades, schema, package identity or signing changes.
- Chooser requests one document, without automatic cache copy. Reject non-local schemes, unavailable/oversized files; inspect source metadata before copy and private scratch metadata before read. Maximum 6,000,000 bytes and 2,000,000 UTF-16 code units. Size checks depend on provider metadata; no guaranteed streaming bound during the copy. Provider compatibility requires physical tests.
- Preview returns only format version, creation timestamp and group count in UI, not personal record values. Temporary private directory is removed after inspection; cleanup failure is disclosed. Original file never deleted. Process termination may leave temporary private files; retention and cleanup must be evaluated before release.
- Structural format recognition does NOT certify authenticity, semantic correctness, or restore eligibility. No SQLite write path, no restore button, no automatic cloud upload. JSON remains unencrypted.
- Next B3B: per-key semantic and cross-record validation; conflict detection, explicit confirmation, verified pre-restore snapshot, atomic write with rollback, active session/notification reconciliation, refresh and native Android tests. Corruption recovery separate. Do not enable restore before gates.
- Mock file-port tests cover cancellation, unsupported URI, size checks, malformed file, metadata-only preview, failed copy and cleanup. CI and physical device results not claimed by this changelog.
- Architecture 360 untouched.
