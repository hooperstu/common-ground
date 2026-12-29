# Adding to the design system (brief for contributors and agents)

Read first: `AGENTS.md`, `src/ds/README.md`, `src/ds/CONTRIBUTING.md`, and one complete existing component with its docs entry (e.g. `src/ds/Table.tsx` and its entry `slug: 'table'` in `src/design/components/data-display.tsx`).

Noodle is Vite 8 + React 19 + TS + Tailwind v4 + Base UI 1.9. The dev server runs at http://localhost:5173 (docs at `#/design`).

## Rules

- Component source in `src/ds/<Name>.tsx`. Style only with token utilities (`bg-surface-1`, `text-fg-muted`, `border-line`, `h-control`, `text-xs`, `duration-(--duration-fast)`, `z-(--layer-popover)`…). `npm run ds:lint` must report 0 errors: no raw colours, palette classes, raw z-index/shadows/durations, and no `@base-ui` imports outside `src/ds`.
- Accessible by construction: correct roles and names, a visible focus ring (`focus-visible:outline-*` like other components), full keyboard support, `prefers-reduced-motion` respected, never colour alone, and it works at 375px wide and in both themes and all three densities.
- **Don't edit `src/ds/index.ts` or `src/ds/CHANGELOG.md`** (several people work at once): import your component in docs from its own file (`../../ds/<Name>`), and put the export lines and changelog lines you want in your report. The maintainer adds them.
- **Docs**: add a new file `src/design/components/<your-area>.tsx` exporting `docs: ComponentDoc[]` (the registry picks up every file in that folder). Each entry fills every field of `ComponentDoc` (`src/design/types.ts`): summary, use/avoid, at least two live examples with code, props tables for every export, guidelines, keyboard, accessibility, related. Copy the style of the existing entries.
- **Dependencies**: prefer none. If one is truly needed (offline-safe, permissive licence, maintained), install it while holding the npm lock so parallel installs don't collide:
  `until mkdir /tmp/noodle-npm.lock 2>/dev/null; do sleep 3; done; npm install <pkg>; rmdir /tmp/noodle-npm.lock`
  Everything must work air-gapped: no CDNs, no external hosts at runtime.
- Don't touch files other people own right now: `src/design/pages/charts/*`, `explorations/*`, `map/*`, tests under `src/**/__tests__/*` (another agent writes those; you may add a test file for your own component named `src/ds/__tests__/<Name>.test.tsx` if vitest is already set up).
- Verify: `npx tsc -b` (ignore errors only in files listed above as others'), `npm run ds:lint` with 0 errors, then open your docs pages in the built-in browser (mcp__Claude_Browser__* tools; open your OWN tab with tabs_create, front it with tabs_select before screenshots) in dark and light (`document.documentElement.dataset.theme='light'`) and at 375px (resize_window preset mobile on your tab; reset to desktop after). No console errors.
- Report: files added/changed, the export lines for `src/ds/index.ts`, changelog lines (naming the FB numbers), anything left undone and why.

Feedback entries in `FEEDBACK.md` are requests from another project: build what is reasonable and consistent with the system; where an entry asks for something that conflicts with the rules, do the consistent version and explain.
