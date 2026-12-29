# Contributing to the design system

The design system is shared code: a change here changes every screen. This
guide says how to propose, build and ship a change so that stays safe.

## Before you build: should it be in the system?

Add something to `src/ds` when **two or more features need it**, or when it
encodes a rule we want everywhere (a confirmation flow, a status tag). A
one-off belongs in the feature, built from system parts.

Ask in this order:

1. **Can an existing component do it?** Check the component pages. A new
   variant or prop is cheaper than a new component.
2. **Is it a pattern, not a component?** If it's a way of combining existing
   components (a filter bar, an inspector), document it under Patterns instead.
3. **Is it a token?** A new colour, size or duration goes in `src/ds/tokens`,
   never inline in a component.

## Which level is it?

Every part has a level, shown on its page (Foundations → Levels lists them
all): **atom** (one control or mark), **molecule** (a few atoms doing one job),
**organism** (a region with its own title or data), **template** (a page's
arrangement, with no data of its own). A **helper** draws nothing.

- **Build a part only from its own level or lower.** A dialog that needs a
  table inside is an organism, or takes the table as children. A test checks
  this from the source.
- **An arrangement used on a second page moves into a shared part.** Into
  Noodle when it isn't about one app's subject; into the app's own shared
  folder when it is.
- **Fix a fault at the lowest level that causes it**, so every page above it is
  fixed at once.

## Changing tokens

Tokens live in three tiers. Edit the source, never the generated files.

- `src/ds/tokens/primitives.ts`: the raw ramps (gray, blue, green, amber, red)
  and data-viz colours. Change these rarely; every theme reads from them.
- `src/ds/tokens/semantic.ts`: what components use (`surface-1`, `fg-muted`,
  `danger-text`). Each theme maps the same names onto primitives. Add the
  name's description to `SEMANTIC_DOCS` at the same time.
- `src/ds/tokens/scales.ts`: density sizes, type, radius, motion, elevation,
  layers.

Then:

```
npm run tokens:build   # regenerates src/ds/generated/tokens.css and tokens.json
npm run tokens:check   # WCAG contrast for every text/fill pair, both themes
```

`tokens:check` must pass. If a new colour fails, move it along its ramp; don't
lower the target.

## Adding a brand

Brands are tier 3 (`src/ds/tokens/brands.ts`): a brand overrides the semantic
colours in both themes, `--font-sans` and `--radius-sm/md/lg`, applied with
`data-brand="<id>"` on `<html>` or any wrapper. Chart colours are not branded.

1. Add the id to `BrandId` and an entry to `BRANDS`: label, `source`,
   `fidelity` (`published` or `derived`; a brand needs a published source) and a `note` that says
   honestly where the values come from, plus a `BrandPalette` for `light` and
   `dark`. Soft tints, fill hovers and the backdrop are derived if left out.
2. `font` must be a system font or bundled in `src/ds/fonts` (woff2, OFL or
   similar licence text, `@font-face` in `base.css`). Nothing is fetched from a
   CDN. No restricted typefaces, and no crests, badges, logos or insignia.
3. `npm run tokens:build`, then `npm run tokens:check`, which checks every
   `CONTRAST_PAIRS` row in every brand and theme. If a pair fails, move that
   colour along its own hue to the nearest passing value and record it in the
   brand's `adjusted` list.
4. Look at it on Foundations → Themes and brands and in the demo, in both
   themes, and optionally `AUDIT_BRAND=<id> npm run audit:contrast`.

## The contrast rule

Every screen built on the system meets WCAG 2.2 AA contrast **as rendered**,
in both themes, at every width. Token pairs passing is necessary, not
sufficient: a token on a surface it wasn't paired with, opacity, a tint over
a tint or text on an image can all fail with every token "valid".

| What | Minimum | WCAG |
|---|---|---|
| Text under 24px regular / 18.66px bold (this includes captions, placeholders, table headers, tags, chart labels, tooltips, coloured and intent text) | **4.5:1** | 1.4.3 |
| Large text: 24px+ regular, or 18.66px+ bold | **3:1** | 1.4.3 |
| UI component boundaries a user needs to find the control (field borders, toggle tracks, checkbox edges) | **3:1** against adjacent colour | 1.4.11 |
| Focus indicators | **3:1** against what's behind the ring. Form fields use two colours: `field-focus` with `field-focus-edge`, 9:1 apart, and one of them reaches 3:1 | 1.4.11, 2.4.7 |
| Meaningful graphics: icons that carry meaning without a label, chart marks, status dots | **3:1** | 1.4.11 |
| Disabled controls (`disabled`, `aria-disabled`), pure decoration, logos | exempt | 1.4.3 |

The system is stricter where its docs promise it: `fg` on panels is held at
**7:1** (long sessions), and every token pair is listed with its minimum in
`CONTRAST_PAIRS` (`src/ds/tokens/contrast.ts`).

How to keep to it:

- **Measure what's painted.** Opacity, `color-mix`, translucent `*-soft` fills
  and stacked tints change the ratio. Compute against the composited colour.
- **Text over images or gradients** is checked at its worst point (the
  lightest or darkest pixel behind any glyph). Add a scrim if needed.
- **Use the pair, not just the token.** `X-text` goes on surfaces and on
  `X-soft`; `X-fg` goes on the `X` fill; `fg-subtle` is still text, so 4.5:1.
- **Don't dim text with `opacity`** to make it secondary; use `fg-muted`.
- **Chart text** is drawn on canvas, which axe can't see. It takes its colours
  from the fg tokens via `src/ds/chartTheme.ts`; the audit checks those
  against `surface-1` and `surface-2`. Don't hard-code chart label colours.
  HTML chart tooltips are DOM and are audited like any other text.
- **A new pairing** (a token on a surface it hasn't been checked on) gets a
  row in `CONTRAST_PAIRS`, so `tokens:check` guards it.

Two checks enforce it:

```
npm run tokens:check     # every CONTRAST_PAIRS row from token source (part of check/build)
npm run audit:contrast   # every route, both themes, 1440px and 375px, in Chrome + axe-core
```

`audit:contrast` writes `src/design/generated/evidence/contrast.json` and
fails on any violation. `scripts/contrast-allowlist.json` is for proven false
positives only, each with a reason; never for a real failure. It needs a local
Chrome, so it runs in `npm run verify`, not in `build`.

## Adding or changing a component

1. **Build on Base UI** for anything interactive (focus, keyboard, ARIA,
   positioning). Style with semantic token utilities only.
2. **Take the shared props.** `intent` for meaning, `size` (`sm | md | lg`)
   mapped to the density tokens, `className` for layout only.
3. **Export it** from `src/ds/index.ts`.
4. **Document it** in `src/design/components/<category>.tsx`: level, summary, when to
   use and not, live examples with code, guidelines, keyboard,
   accessibility, props, related. The page appears in the docs automatically.
5. **Check it** in both themes and all three densities, with the keyboard
   only, and at a narrow panel width.
6. **Log it** under `## Unreleased` at the top of `src/ds/CHANGELOG.md`. The version is bumped when it is released (below).

## Definition of done

A component change ships when all of these hold:

- `npm run check` passes: contrast, ds lint and types.
- `npm run audit:contrast` passes: the rendered pages meet the contrast rule.
- It works with keyboard alone, and focus is always visible.
- It reads correctly with a screen reader (name, role, state).
- It looks right in dark and light, compact and comfortable.
- No raw colours, z-indexes, shadows or durations (the lint enforces this).
- Its docs page is updated, including props and do/don't.
- The changelog has an entry.

## The lint

`npm run ds:lint` (part of `npm run build`) fails on:

| Rule | Catches | Use instead |
|---|---|---|
| `no-raw-colour` | `#fff`, `rgb()`, `oklch()` | semantic tokens |
| `no-palette-class` | `bg-blue-500`, `text-white` | `bg-primary`, `text-fg` |
| `no-raw-z` | `z-50`, `zIndex: 10` | `z-(--layer-modal)` |
| `no-raw-shadow` | `shadow-lg` | `shadow-elevation-2` |
| `no-raw-duration` | `duration-200` | `duration-(--duration-base)` |
| `no-base-ui-outside-ds` | importing `@base-ui/react` in app code | a ds component |
| `text-limits` | a page subtitle over one sentence or 80 characters; a NonIdealState description over two sentences or 130 | shorter text; explanations in the help pages |
| `long-text` (warn) | three or more sentences of running text on a screen | the help pages |
| `panel-padding` | a List straight inside a Panel with no inset | Panel `padded` |
| `component-in-content-style` | a Noodle component inside `noodle-content`, or in a DocumentFrame that has it on | the class on the plain HTML only; `contentStyle={false}` |

It warns on off-scale font sizes and fixed control heights. For a real
exception, add `// ds-lint-ignore: <reason>` on that line. The reason is
required by review.

## Versioning

The system follows semantic versioning, from `package.json`:

- **Patch**: a fix with no visible API change.
- **Minor**: a new component, prop, variant or token.
- **Major**: removing or renaming anything, or changing a token's meaning.

Changes are logged under a `## Unreleased` heading at the top of the
changelog as they land (start one if there isn't one). Anything an app must
change code for goes under `### Breaking`, first, ending with **To adopt:** and
what to do. The release lists every Breaking bullet since the app's version at
the top of its UPGRADE.md. Releasing stamps the heading:

```
npm run ds:release -- --bump minor
```

bumps `package.json`, renames `## Unreleased` to `## <version> (<date>)` and
builds the drop-in folder `releases/noodle-<version>/` (see
[VENDORING.md](./VENDORING.md)). It refuses if `npm run check` fails or the
Unreleased entry is empty.

Deprecate before removing: mark the prop or component `@deprecated` in its
JSDoc with what to use instead, note it in the changelog, and remove it in the
next major.
