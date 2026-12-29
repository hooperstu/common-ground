# tokens.json contract

`generated/tokens.json` is read by tools that can't read CSS: server-side chart
and PDF renderers, plotting styles (matplotlib, ggplot2), design files. Its
`$schema` is `noodle-tokens/1`. Within one `$schema` the names below never
change or go away; values can change in any release (that is what a release
is for). Removing or renaming one is a breaking change: `$schema` moves to
`noodle-tokens/2` and the changelog says so under `### Breaking`.

Stable names:

- `dataviz.categorical.{light,dark}`: series colours, hex, in order.
- `dataviz.sequential.{light,dark}`: low to high, hex.
- `dataviz.diverging.{light,dark}`: negative to positive, the middle is neutral.
- `dataviz.tone.{light,dark}.{red,orange,yellow,green,blue,grey,purple}`: meaning colours. Grey is the colour for "Other".
- `dataviz.status.{light,dark}.status-{active,pending,blocked,archived}`: lifecycle status colours, as OKLCH `{ l, c, h }`.
- `semantic.{light,dark}.{fg,fg-muted,fg-subtle,line,line-strong,line-field,surface-0,surface-1,surface-2,primary,success,warning,danger,primary-fg,success-fg,warning-fg,danger-fg}`:
  each `{ $type: 'color', $value }`, where `$value` is a `{primitive.<ramp>.<step>}` reference.
- `primitive.<ramp>.<step>`: `{ $type: 'color', $value }` where `$value` is `oklch(l c h)`: the colours references resolve to.
- `brand.<id>.font`, `brand.<id>.radius`, `brand.<id>.color.{light,dark}.<semantic name>` (or `'{semantic}'` for the default brand),
  `brand.<id>.chart.{light,dark}` with `categorical`, `sequential`, `diverging`, `tone`, `reference` (or `'{dataviz}'`).
- `type.<step>.{size,line}` (px), `radius.<step>.px`, `size.<name>`.
- `marking.{official-sensitive,secret,top-secret}.{fill,fg}`: protective-marking colours (MOD.UK Design System palette), each `{ $type: 'color', $value: '#rrggbb' }`, beside `level` (the marking's name) and `source`. The same in every theme and brand.
- `fieldFocus.{field-focus,field-focus-edge}`: the ring and edge of the form field in use, each `{ $type: 'color', $value: '#rrggbb' }`. The same in every theme and brand.
- `print.{margin-block,margin-inline,banner-space}.mm`: the printed page's margins and the room kept for the marking banners (millimetres).

Checked by `src/ds/__tests__/tokens-contract.test.ts`, which runs in `npm run check`.

## Print contract (FB-070)

How Noodle content prints in a browser, so a server-side PDF renderer (for
example a Go one) can produce the same paper. The browser side is the
`@media print` block of `base.css` and the print block of
`generated/tokens.css`; `src/ds/__tests__/print-contract.test.ts` checks that
each numbered rule below is still in that CSS, and runs in `npm run check`.
Names in `code` are tokens.json paths above. Same stability promise: a rule
here changes only with a changelog line, and removing one is breaking.

1. **Page box.** Margins `print.margin-block.mm` top and bottom,
   `print.margin-inline.mm` left and right. Page size is the printer's (A4 or
   Letter); Noodle sets none.
2. **Colours.** Always the light theme: `semantic.light.*`, or
   `brand.<id>.color.light.*` for a brand, whatever the screen showed.
   Backgrounds are not printed, except the marking band's fill.
3. **Marking on every page.** When the content carries a marking, every page
   has a band at the top and the bottom edge of the page area (inside the
   margins), full width, 20px high, the marking text uppercased, semibold,
   `type.2xs`, centred, then ` · ` and the caveats, if any. Fill and text by
   the marking's colour: a marking that is, or starts with,
   OFFICIAL-SENSITIVE, SECRET or TOP SECRET takes `marking.<level>.fill` and
   `marking.<level>.fg` (official-sensitive, secret, top-secret), no rule.
   Any other marking (OFFICIAL too) takes
   its intent: none = `surface-2` fill, `fg` text, a 1px `line-field` rule on
   the side facing the content; primary, success, warning, danger = that
   colour's fill and its `-fg` text, no rule. Danger red is never a standard
   level's colour. The content keeps
   `print.banner-space.mm` clear at the top and bottom of every page for the
   bands. (Browsers draw the band as a fixed element inside the page area, not
   in an `@page` margin box: see "Not covered".)
4. **Content style.** Content inside `.noodle-content` (DocumentFrame's body by
   default) uses the brand font (`brand.<id>.font`), body text `type.xs`
   (`type.sm`, the reading role, when the element has `data-reading`, as
   DocumentFrame's body does by default),
   headings h1 `type.xl`, h2 `type.lg`, h3 `type.md`, h4 `type.sm`, h5 and h6
   `type.xs`, all semibold; captions and figcaptions `type.2xs` in `fg-muted`
   (a table caption is `type.sm` semibold, above the table). Table cells have
   a 1px `line` rule below, `line-strong` under the header row and above the
   footer row; cells marked `data-numeric` align right with tabular figures.
5. **Never split:** a table row, an image, a chart (`[data-chart]`, printed as
   a light-theme image), anything with `data-print="keep"`.
6. **Kept whole where it fits** (inside `.noodle-content`): `figure`,
   `details`, `pre`, `blockquote`. One taller than the page area still breaks
   (browsers treat this as a preference).
7. **Tables may break between rows.** The header row (`thead`) repeats at the
   top of each page and the footer row (`tfoot`) at the bottom. A caption stays
   on the same page as the start of its table. `data-print="keep"` on a table
   keeps the whole table on one page.
8. **Headings stay with what follows** (no break after h1 to h6). Paragraphs
   and list items leave at least 3 lines at the foot and the head of a page
   (orphans and widows 3).
9. **Folded content prints open.** Every `<details>` prints open, summary
   first.
10. **Link addresses.** An external link (`href` starting `http`) in running
    text (inside `main`, `.noodle-content` or `data-print="links"`) is followed
    by ` (<href>)` in `fg-muted` at `type.2xs`, unless it has
    `data-print-url="none"`.
11. **Chrome hidden.** Anything with `data-print="hide"` does not print;
    anything with `data-print="only"` prints but is not on screen.

Not covered (no rule, so a renderer may choose, and browsers may differ):

- `@page` margin boxes: no running header or footer, no page numbers
  ("Page n of m"), no title or "Printed by" line in the margins. Browsers can't
  fill margin boxes from the document's own text without an inline style, which
  a strict CSP forbids, so the marking is drawn inside the page area (rule 3).
- Page size, orientation and bleed.
- Whole tables are not kept on one page unless marked `data-print="keep"`
  (rule 7): a long table would leave pages part-empty.
- Rule 9 relies on `::details-content` (Chrome 131, Safari 18.4, Firefox 143);
  older browsers print a closed `<details>` closed unless the page uses
  `usePrint` or `PrintButton`, which open them on `beforeprint`.
- Anything outside `.noodle-content` styled by the app's own utilities.
