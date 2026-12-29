# Upgrading to Noodle 0.76.0

From 0.75.0: check your copy has no local changes
(`node <your noodle folder>/scripts/check-release.ts`; they would be lost), delete the
old folder, drop this one in its place, then run your lint and type check.

## Breaking changes since 0.75.0

None.

## Files changed since 0.75.0

**Changed (7):** `CHANGELOG.md`, `DecisionBar.tsx`, `Page.tsx`, `README.md`, `Toast.tsx`, `VERSION`, `index.ts`

## Changelog since 0.75.0

### 0.76.0 (2026-12-29)

#### Changed

- **DecisionBar holds one main button**: `action` replaces `decisions`. 0.75.0
  drew two solid buttons side by side, which breaks rule 4. When work can end
  two ways, the button opens a Dialog with a RadioGroup. Workflow steps shows
  it, and no longer shows Send back as a secondary button. (FB-433)
- **Toasts keep out of the way**: a phone shows only the newest, and leaving a
  Page clears the ones raised before. One raised as the page is left stays.
  (FB-434)
