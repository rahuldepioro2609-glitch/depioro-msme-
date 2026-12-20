# WCAG 2.1 AA Accessibility Audit

> Last updated: 2026-12-20 (Phase P185)

## Automated Checks Implemented
- **Theme Token Contrast (`server/src/lib/accessibilityAudit.ts`)**: verifies all 10 light and dark DEPIORO AI surface/text token pairs (`web/src/index.css`) meet WCAG 2.1 AA `>= 4.5:1`.
- **HTML Shell Hygiene (`web/index.html`)**: `<html lang="en">`, non-empty `<title>`, and zoom-safe viewport (`width=device-width, initial-scale=1.0`, no `user-scalable=no`).
- **Reduced Motion (`web/src/index.css`)**: global `@media (prefers-reduced-motion: reduce)` rule clamps animations, shimmer, pulse, and transitions for motion-sensitive users.
- **Focus Visibility (`web/src/index.css`)**: global `*:focus-visible` `2px solid var(--dp-brand)` outline with `2px` offset.
- **Keyboard & Skip Links (`Layout.tsx`, `ShortcutsModal.tsx`, `CommandPalette.tsx`)**: WCAG skip-to-content link, global `⌘K` command palette, and `?` shortcuts modal.

## Deferred Manual Staging Checks
- Screen-reader walkthrough (VoiceOver / NVDA) across Login, Overview, Studio, Billing, and Mobile Inbox.
- Automated axe-core / Playwright accessibility assertions during **P187**.
