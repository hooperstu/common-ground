# Noodle 0.76.0

This folder is the whole Noodle design system, version 0.76.0. Drop it into your
app as-is (for example as `src/vendor/noodle/`); don't edit files inside it.

1. Import the CSS once, after Tailwind, tokens first:
   `@import './vendor/noodle/generated/tokens.css';` then `@import './vendor/noodle/base.css';`
   (base.css has `.noodle-content`, the content style for plain HTML). Optional, after base.css:
   `@import './vendor/noodle/content-govuk.css';` maps GOV.UK class names inside `.noodle-content`.
2. Import components from `index.ts`: `import { Button, Table } from './vendor/noodle'`.
3. Set `data-theme` (dark|light) and `data-density` (compact|default|comfortable) on `<html>`.

Peer dependencies: React 19, Tailwind v4, `@base-ui/react` (and `echarts` for Chart,
`maplibre-gl` for Map); versions are in Noodle's package.json.

- **Check your copy:** `node src/vendor/noodle/scripts/check-release.ts` (exit 1 if
  files differ from MANIFEST.json), or drag this folder onto Resources › Releases in
  the Noodle docs.
- **Lint your code:** `node src/vendor/noodle/scripts/ds-lint.ts --root . --src src --ds src/vendor/noodle`
- **Upgrade:** delete this folder and drop in the new release; read its UPGRADE.md.
- If your TypeScript config has no Node types, exclude `src/vendor/noodle/scripts`.

Node 22.6 or later runs the two scripts (they are TypeScript). Everything works offline.

---

# Noodle design system

Built for work. Noodle is the design system for software people use all day:
data platforms, operations consoles, analyst workbenches. Dense, keyboard-first
and accessible, with every rule checked on every build.

- **Docs:** run the app and open `#/design` (or ⌘K → "Open design system").
  Foundations, a page per component (usage, examples, props,
  accessibility), patterns, token reference, contributing and changelog.
- **Code:** everything is exported from `src/ds/index.ts`. App code imports
  from `./ds`, never from `@base-ui/react` directly.
- **Built on:** [Base UI](https://base-ui.com) for behaviour and accessibility
  and Tailwind CSS v4 for styling.

## Structure

```
src/ds/
  tokens/            source of truth (TypeScript)
    primitives.ts    tier 1: colour ramps, data-viz colours
    semantic.ts      tier 2: names components use, mapped per theme
    scales.ts        density sizes, type, radius, motion, elevation, layers
  generated/         tokens.css + tokens.json (npm run tokens:build; don't edit)
  base.css           fonts and element defaults
  *.tsx              components
  theme.ts           useTheme, useHighContrast, useDensity, useSize, initTheme
  CONTRIBUTING.md    how to change the system (also in the docs)
  CHANGELOG.md       versions (also in the docs)
src/design/          the docs site; pages register themselves by file
scripts/
  build-tokens.ts    tokens → CSS + JSON
  check-contrast.ts  WCAG check of every pair, both themes
  audit-contrast.ts  WCAG check of every rendered page (Chrome + axe-core)
  ds-lint.ts         enforces the rules below
```

```bash
npm run check            # contrast, ds lint, no external URLs, manifest, types, tests (also run by npm run build)
npm run audit:contrast   # rendered-page contrast, every route, both themes (needs Chrome)
npm run verify           # check + build + audit:contrast
```

## Rules

1. **Use tokens, never raw values.** Every colour, z-index, shadow and
   duration is a token (`bg-surface-1`, `z-(--layer-modal)`,
   `shadow-elevation-2`, `duration-(--duration-base)`). `npm run ds:lint`
   fails on raw values.
2. **Intent, not colour.** Components take
   `intent: 'none' | 'primary' | 'success' | 'warning' | 'danger'`. It says what
   something *means*. Intent is never the only signal: pair it with text or an
   icon.
3. **Density is a token.** Heights come from `h-control`, `h-row`,
   `h-header` and `h-bar`, which follow the user's density setting (compact,
   default, comfortable). Text uses the type scale only: body 14px / 10.5pt
   (`text-xs`), labels and captions 12px / 9pt (`text-2xs`), never smaller.
   Pick the size from its job in `TYPE_ROLES` (or `<Text kind="caption">`);
   ds-lint blocks any other size. Don't invent sizes.
4. **One solid button per region; three kinds, one look each.**
   Two outcomes that both move the work on (approve, or request changes) are
   one button that opens a Dialog with a `RadioGroup`: never two solid buttons
   side by side, and never one of them drawn as secondary, which reads as
   Cancel (FB-433).
   `intent="primary"` for the main action, `secondary` (bordered, the default
   with no intent) for every other text button, text buttons in table rows
   included; `minimal` only for icon-only buttons and buttons in a `Toolbar`
   (or `role="toolbar"`) (FB-185, FB-188). No `outline` (old name of
   secondary), no filled grey `solid` without an intent; a chosen state is
   `active`. ds-lint `button-kind` enforces it.
5. **Icon-only buttons need a label.** `IconButton` requires `label`: it is
   the accessible name and the tooltip.
6. **Confirm real-world actions.** Anything that writes back (dispatch,
   reroute, delete) goes through `ConfirmDialog`. Name the action on the
   button ("Reroute 12 shipments", not "OK"), say what will happen, and report
   the result with a toast (with Undo when possible). When the action is
   audited, `reason` asks why (FB-276).
7. **Right container for the message.** `Callout` explains a region;
   a toast reports what just happened; `Dialog` asks for a decision;
   `NonIdealState` fills an empty or failed panel; `Tooltip` is a short hint
   only, never the only way to reach information.
8. **Every view is a `Panel`.** Same header height, title on the left,
   legend and actions on the right, so headers line up across the workspace.
   A panel that holds one record names its `kind` before its title (FB-201).
9. **Numbers are tabular.** Put `data-numeric` on anything with figures
   that should line up.
10. **Charts follow the dataviz rules.** Status series use `STATUS_SERIES`
    (`src/ds/status.tsx`) in its fixed order; status words use `StatusTag`; a legend is always shown for
    two or more series; hover shows exact values. Never write an ECharts
    option by hand: an exploratory chart comes from `chartSpec`, a report
    chart from `reportkit.chartOption`. A kind neither has goes in
    FEEDBACK.md.
11. **Table columns hug short values and fill with long ones.** A column of
    short, bounded values (tags, statuses, kinds, dates, counts, a pipeline or
    compartment name, row actions) is `fit: 'hug'`: as wide as its widest
    cell, never wrapped. Names, titles, ids, paths and free text are
    `fit: 'fill'` (the default) and wrap, so a table never runs past its
    container (FB-192).
12. **Search left, filters right.** A list's search box and filters sit in
    one strip directly above the list: the search box first, on the left;
    filters and list actions (Export, Columns) on the right. Table draws it
    from `search` and `toolbar`; any other list uses `ListToolbar`. Never in
    a Panel or page header's `actions`. More than four filters: a filter
    panel. `npm run ds:lint` (`list-controls-in-header`) fails on a search
    box or filter in a header (FB-205). Fields in a dialog, drawer, popover
    or menu that a header button opens are a form, not a filter (FB-272).
13. **Graphs and flows run top to bottom, never left to right.** Sources sit
    at the top and each step sits below what it is built from; arrows leave
    the bottom of a node and enter the top of the next. `PipelineGraph`,
    `LineageGraph`, `layeredLayout` and `layoutLineage` do this by default;
    a Sankey chart is `orient: 'vertical'` and a tree `orient: 'TB'`. Time
    axes (timelines, Gantt, run history strips) still run left to right:
    they are time, not flow (FB-222).
14. **A block's header names it and never counts its rows.** The title of a
    Panel, PanelHeader or PageSection is a noun ("Reports", "Versions"), and
    its `actions` hold no count either: the rows already show how many there
    are. A list cut short says so under it ("Showing 100 of 2,400 rows"); a
    figure people act on is a `Stat`. A count belongs only where the rows
    are out of sight: a closed Disclosure, a tab, a sidebar item. `npm run
    ds:lint` (`panel-count`) fails on a count in either place (FB-290).

15. **What a person may not see doesn't exist.** It reads "Page not found",
    word for word the same as an address that was never issued, and no list,
    count, placeholder or lock hints at it. A field policy hides is left out;
    an action they can never take isn't drawn. `refused` and `WithheldValue`
    are only for things the product has decided people may know about. A lock's
    reason says what sets the value, never that this person lacks permission.
    Nothing on screen invites an access request: `npm run ds:lint`
    (`access-request`) warns on "Request access" and "Ask … for access"
    (FB-250, FB-270).

## Using it in another project

Drop in a release folder built by `npm run ds:release` (`releases/noodle-<version>/`); release, adopt, check and upgrade are in [VENDORING.md](VENDORING.md).

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md): when something belongs in the
system, how to change tokens, how to add a component and document it, the
definition of done, and versioning. Changes are logged in
[CHANGELOG.md](./CHANGELOG.md).
