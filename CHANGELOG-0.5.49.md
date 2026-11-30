# WeekFlow 0.5.49 — Backup Security

Candidate, not a released APK.

- Adopts the two exact dependency versions from successful isolated PR 177 candidate: expo-crypto 57.0.4 and @noble/hashes 2.4.0. Candidate scan: 3 moderate, 0 high/critical findings; final integration audit still required.
- Versioned encrypted envelope: AES-256-GCM, native random nonce checked at 12 bytes, tag 16 bytes, random salt 16 bytes, PBKDF2-HMAC-SHA256 600000 iterations, 32-byte key, authenticated metadata. Fixed parameters and bounded lengths before decryption; authenticated plaintext must pass existing backup parser. Generic errors; no silent plaintext fallback.
- Privacy screen defaults to encrypted export, encrypted import and encrypted mandatory pre-restore external backup. Explicit legacy JSON import remains for compatible existing files. Passphrase at least 12 UTF-16 code units; repeat on export; no password recovery or storage. JS strings/native key memory cannot be guaranteed wiped.
- File adapter encrypts before file creation and verifies output readback. Decryption occurs in memory; encrypted file copy cleanup follows existing inspection rules. Old unencrypted files and existing SQLite/checkpoint storage are NOT retroactively encrypted.
- Automated tests use the actual noble KDF with a Node-backed Expo mock, independent Node envelope decryption, tampering, wrong passwords, Unicode, bounds, encoding failure before file creation, legacy path and existing restore protections. Not a native crypto test.
- Native Android acceptance: actual encryption/decryption and cross-device interoperability, nonce/tag behavior, password UI focus and keyboard, low-memory/large files, wrong password and tamper, interrupted export, backup/restore/undo/reload and existing signed APK upgrade. Real device timing of 600000 iterations unknown. Update privacy documentation before commercial release.
- No server, schema, package ID or signing configuration change. Architecture 360 untouched.
- Next agreed work: WF-UX-AUD-001 control/interaction audit after security and data protection QA; no expansion of commercial functionality before that review.
