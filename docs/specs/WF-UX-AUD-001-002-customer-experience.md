# WF-UX-AUD-001 / 002 — Customer experience and truthful product copy

Owner agreed: every customer-visible control must have a real purpose, an available action, accessible state and meaningful feedback. Remove developer-only instructions from the commercial UI. Do not replace technical detail with unsupported success claims. Legal disclosures, security consequences and consent must remain understandable and accessible.

## First pass (static code review, candidate)
- Move: do not reset exercise clock for same-exercise fallback; explain when no alternative exists; disable swap while paused.
- Navigation: selected tab does not redundantly replace its exact route; selected accessibility state.
- Notifications: customer-facing status is derived from actual native permission/channel/pending count and current preferences. Pending alarms after disabling are not misrepresented as cancelled. Unknown is not success. Old asynchronous preference-change responses cannot overwrite newer feedback. Five-second local troubleshooting test remains for enabled reminders; 24-hour and remote push tests and advanced counts gated by __DEV__ in UI and handlers. Signed production builds do not expose these internal controls. Native QA for these diagnostics requires a development build.
- Assistant: verified-account gate when cloud configured; no unsupported network error text, competing local proposals or stale response from previous focus/account; preserve explicit transmission notice. Endpoint configuration alone does not prove actual service availability.
- Account: account access recovery is not planning recovery. Backups are independent of account and constrained by compatibility.
- Privacy: explain local records, optional visual AI transmission, credentials excluded from backup, password loss, restoration limitations; align full privacy policy draft with implemented backups, optional remote services and developer-only push. Do not imply encrypted SQLite. Legal and data-safety review remains required.
- Weekly planner: natural wording, do not equate all plan invalidation with changed shifts.

## Next
Audit remaining routes and shared components (Now, Week, Move, Food, Rest, Habits, Garden, import, onboarding), empty states, input errors, unavailable actions, destructive confirmation/undo, redundant access, accessibility, tablet/small-screen layouts. Verify the actual effects of each action and any visible text on a physical Android device. Preserve useful functionality unless evidence supports removal. No new app version yet; this is an audit patch, not a release. No changes to signing or Architecture 360.
