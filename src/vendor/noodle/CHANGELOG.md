# Changelog

All notable changes to the design system. Versions follow semantic
versioning; see Contributing.

## 0.76.0 (2026-12-29)

### Changed

- **DecisionBar holds one main button**: `action` replaces `decisions`. 0.75.0
  drew two solid buttons side by side, which breaks rule 4. When work can end
  two ways, the button opens a Dialog with a RadioGroup. Workflow steps shows
  it, and no longer shows Send back as a secondary button. (FB-433)
- **Toasts keep out of the way**: a phone shows only the newest, and leaving a
  Page clears the ones raised before. One raised as the page is left stays.
  (FB-434)

## 0.75.0 (2026-12-29)

### Added

- **EditableValue**: a value in a document that is changed by pressing it where
  it stands, and keeps the old value beside the new one until the change is
  agreed. (FB-430)
- **DecisionBar**: the bar that stays at the foot of a review, with its save
  state and its decisions drawn as equals. Toasts stack above it. (FB-431)
- **FormSteps `reviewExtra` and `doneLabel`**, and `multiline` on a text field:
  say what submitting will do under the answers, name the toast, and ask for a
  reason in a box of several lines. (FB-432)

### Fixed

- **FormSteps review on a phone**: a long label no longer squeezes its answer to
  one word a line. (FB-432)

## 0.74.0 (2026-12-29)

### Added

- **Panel `surface` takes 2 and 3 as well as 0 and 1**: 3 is lighter than an
  ordinary panel, for the one thing to look at; 2 is darker, for what supports
  the rest.
- **DataGrid `cellSelection`**: Shift+Space chooses the whole row and Ctrl+Space
  the whole column; Shift with the arrow keys then adds more of them. (FB-408)

### Changed

- **Light mode has no plain white background.** The page is a light, near-neutral
  shade; the side navigation is a step darker and the header another; panels are
  a step lighter. Pure white is only for menus, dialogs and fields. The levels
  follow what Carbon (Gray 10), Polaris and Blueprint do. Dark, High
  contrast and the other brands are unchanged.

### Fixed

- **An empty date or time is blank in Safari.** Safari fills one with a sample,
  such as today's date or 12:30, so DateInput and TimeInput looked answered. A
  TextInput with a date or time `type` is fixed too, when its `value` is
  controlled. (FB-407)
- **DataGrid's current cell stands out in dark.** Its outline takes the focus
  colour; the main colour was too close to a chosen cell's blue. (FB-408)

## 0.73.0 (2026-12-29)

### Changed

- **New colours, from the Royal Navy Design System's colour tokens.** Every
  colour in the default brand is now a published Navy step (Apache 2.0), apart
  from the greys mixed between two of them. Buttons are navy (Action 800) in
  light and Action 700 in dark, no longer bright blue. The header is a grey
  step, not pale blue; panels are near-white in light and lifted further off the
  page in dark. Token names are unchanged, so an app picks this up on upgrade.
- **Chart colours changed with them.** Blue then gold come first; violet is the
  sixth slot and the orange is no longer second. Status, tone, sequential and
  diverging colours follow the same palettes. A chart that hard-codes an old hex
  will no longer match.
- **Info is blue, not teal.** The Navy palettes have no teal, and their own
  information colour is Action. Info stays a tint with an icon; a solid button
  is navy.
- **High contrast** keeps pure black and white and takes its colours from the
  same palettes, with all text at 7:1. **Charcoal** links and focus follow too.
- The `teal` and `purple` primitives keep their names and now hold the Navy's
  Supplementary F (sea green) and C (magenta).
- **A brand's own tint is lighter in light mode.** Where a brand sets no
  `primary-soft`, it is now 8% of its main colour, was 13%, so link text on a
  selected row reaches 4.5:1. That pair is now part of the contrast check.

## 0.72.0 (2026-12-28)

### Added

- **`Pagination`**: Previous and Next with the range showing ("21–40 of 340"),
  for a long list of panels, cards or sections. It is the strip Table already
  drew under its rows, now a part of its own; Table uses it. (FB-406)

## 0.71.4 (2026-12-28)

### Fixed

- **AppBar leaves room for a count on its last button.** Since 0.71.0 a button's
  count sits further out, clear of the label, so the count on Open navigation
  hung 5px past a phone's window and the page scrolled sideways. (FB-404)

## 0.71.3 (2026-12-28)

### Fixed

- **A run in a list or grid cell stays on one line.** Its time taken used to wrap
  under the status in a narrow column and spill into the rows around it.
  SourceCollection now gives a run column room for the time as well as the tag.

## 0.71.2 (2026-12-28)

### Changed

- **Collection no longer says "Tick rows to approve or reject several at once"**
  above a list with stage moves. The key hints stay.

### Docs

- **80 prop descriptions that only repeated the prop's name are blank**, such as
  "The icon." and "Layout.".
- **Demo**: the line under the urgent work orders notice and the sprint goal on
  the Work board are gone.

## 0.71.1 (2026-12-28)

### Docs

- **The docs home page is rebuilt**: Built for work, five clips of real screens
  in both themes, Atomic Design and Charts. The principles and the figures strip
  are gone.
- **Overview, Foundations and Patterns pages are shorter**: lines that narrated
  the page or gave the reasoning behind a rule are cut; the rules stay.
  Introduction no longer has a "Who it's for" section.
- **A second, harder cut of the same pages**: text that repeated a heading, a
  diagram or a table next to it is gone, a rule whose heading says it all is
  the heading alone (`Rule` in the docs kit takes no body), and Principles lists
  only how each one shows up.
- **Component pages say less**: accessibility lines that only described what a
  component already does are gone (the ones that ask something of you stay),
  most summaries are one sentence, and vague guidelines are cut. Records, Data
  layer and the do and don't rows that repeated a rule on their page are cut
  too.
- **Chart pages show the chart and when to use it**: the sentence describing
  each chart and the notes on how it was drawn are gone. 37 long component
  summaries are rewritten as one line, and Saving changes, Themes and brands,
  Dashboards, Status vocabulary and Records are cut again.
- **The Pipelines clip on the docs home page is recorded again**, from the page
  as it is now, without the line under its title.

## 0.71.0 (2026-12-28)

### Added

- **`FilterMenu`** and **`FilterChips`**. A list's filters: a button each up to
  three, one Filter button past that, and chips for what is on.
- **Gantt**'s today marker is purple, with its own `today` and `today-fg` tokens
  and a `purple` ramp. It was the same blue as a bar.
- **Collection** lists colour the key as the link and leave the title plain.
- **Gantt**: drag the label column's edge, or press the arrow keys on it, to
  widen it. Rows take `aside` (an Avatar) and `iconColor`.
- **Option `color`**: the colour of an option's icon, for telling kinds apart.
- **Field `card: 'icon'`**: a board card shows the option as its icon.
- **Transition `main`**: when the first transition is the primary button.
- **Collection `toolbar`**: `false` drops the search and filter strip on a page
  with its own query bar.
- **Collection `newButton`**: `false` hides New where the app bar already has it.
- **`DateTag`**: a day or a moment as a pill. **`formatWhen`**: a moment on screen.
  **`needsYear`**: whether a date needs its year.
- **Table `dropColumns`**: when the columns don't fit, the last ones go first,
  before anything wraps or stacks.
- **VisualBuilder**: a chart or table made by choosing a data mart and its
  columns from lists, with the same visual always there as code. Picking a mart
  fills in the columns that suit the chart, so it draws at once. Code edited by
  hand is kept until the person asks for the choices back. `fitFields` is the
  same filling-in on its own, for templates. (FB-395)
- **ChartPicture**: a small drawing of each report visual, in the theme's
  colours, for tiles. `kinds` draws up to four together for a template. (FB-395)
- **Palette** has `view="tiles"`, showing each item's `picture`. (FB-395)
- **Notebook** `drop.type` takes several drag types, and `onDrop` is told which
  one arrived, so visuals, marts and templates can all be dropped. (FB-395)
- **DocumentFrame** `sections`: a long document read one section at a time, with
  a list to pick from, Previous and Next, and "Whole document". Paper always has
  all of it. `section` and `onSectionChange` keep the choice in the address.
  (FB-366)
- **ConfirmDialog** `reason.options`: pick a reason from a fixed list of radio
  buttons. `onConfirm` gets its value. (FB-323)
- **EditableText**: long text shown in full, with Edit, Cancel and Save. (FB-400)
- **CommandPaletteTrigger**: the button that opens the command palette, with its
  words and keys; an icon on a phone. The Layout page now says what goes where
  in an editor's app bar and toolbar. (FB-399)

### Fixed

- **Collection date columns** sort by date. They sorted by the day number.
- **Button:** `active` on a secondary button now shows its pressed fill.
- **Button:** `active` on a filled button now shows: the hover fill held, with an inner ring. The `count` badge sits clear of the label.
- **Report charts keep their words inside and apart** (FB-394). Axis names no
  longer print over the numbers, end labels are not cut, every row of a bar
  chart is named, heatmap columns are all named, and reference line labels sit
  inside the plot. A chart that needs more height than it was given (many rows,
  many small charts, a deep tree) takes it.
- **Small multiples**: titles sit above their charts and the key above them all.
- **RAG strips, rank, burn-down and control charts keep the order of the rows**
  when periods are written in words ("Week of 8 Nov 1915"). They were sorted as text, so November
  came before October.
- Report charts write a whole day held as text as "11 Jan 1915".
- **A page of many charts can be scrolled while they are drawn.** Charts take
  turns, in page order, each in the space it already has. A chart of more than
  500 marks appears without easing in; `animation` in the option overrides
  that. (FB-396)

### Changed

- **Collection's toolbar**: with more than three filters they share one Filter
  button. Swimlanes and the card checklist are in a Display menu. The record
  count is read out, not shown.
- **Board cards** always read in the same order: type, key and priority; title;
  date; size and person. A checklist shows only when it is switched on.
- **Collection's list** stays a table on a desktop: it drops its last columns
  when they don't fit. A `card: 'icon'` field leads the title instead of taking a column.
- **Backlog** shows `card: 'icon'` fields as icons.
- **Record keys** (ING-401) are in the link colour in lists, cards and Backlog.
- **Neutral Tag** has a stronger fill and full-strength text.
- **Avatar** uses ten pastels, one per person, kept apart from the status and
  chart colours. It was grey, and each size is one step larger so wide initials
  fit.
- **`formatDay`** leaves out the year unless the day is a year or more away. Use
  `formatUtc` for an export or a log. Date and timestamp fields draw a
  `DateTag`.
- **Gantt's label column** starts at 20rem, 28rem on a wide screen (was 15rem).
- **Button:** a tertiary button with a label (`variant="minimal"`) now has a hairline border and full-strength text, so it reads as a button a step below secondary. Icon-only buttons and IconButton are unchanged. Nothing to change in your code; toolbars with labelled minimal buttons gain an outline.

### Docs

- **Page openings in the "Built for work" voice.** Noodle is described as the
  design system for work software. The openings of Getting started, five
  foundations pages, nine pattern pages and the charts overview say the
  situation first and speak to the team building the screen. Logo gains "Name
  and brand line"; Levels names atomic design; the README opening is rewritten.
  No component or token changed.
- **Button page cut down.** The three types (primary, secondary, tertiary) and
  Link are shown side by side, each with how to write it and when to use it.
  Guidelines are one line each. The component is unchanged.
- Button page cut again to the level of Blueprint, Fluent and Moon: a one-line summary, the types, examples, three guidelines. Anatomy removed from Button and Dialog. The component page template skips an empty When to use or Accessibility section.
- Documentation pages no longer show a line of text under the page title.
- Example captions removed from every component, pattern, foundation and chart page (442). Examples now carry a title only.
- Button page: the types example is a matrix of every type (primary, secondary, tertiary) in every meaning and state.
- Component pages cut to the Button level: anatomy and do and don't sections removed from every page, and each guideline is a rule and at most one sentence. IconButton and Tag gain a types matrix.
- Callout, Toast, ProgressBar, DataBar, Checkbox, Switch, RadioGroup, Select, Combobox, TextInput, NumberInput, Stat, Spinner, SegmentedControl, ToggleGroup, SaveStatus, RunProgress, HeatCell, Field, DateInput, ColourInput, FileInput, MarkingBanner, CodeBlock, LiveProgress and Timeline pages open with a matrix of their types, meanings or states.

## 0.70.1 (2026-12-27)

### Fixed

- **`htmlLabels`** labels a point on every copy of the world in view. On a map
  wide enough to repeat the world, the copies at its edges had no name or
  count. (FB-398)
- **Map**: a counted circle is solid, so its count keeps 4.5:1 on a dark map.
  It was 0.9, which gave 4.3:1. (FB-398)

## 0.70.0 (2026-12-26)

### Added

- **`field-focus` and `field-focus-edge` tokens**, the same in every theme and
  brand, for a field the system doesn't have. Use the two together: yellow alone
  is about 1.3:1 on white.
- **MultiSelect**: pick several values from a long list by typing. Each choice
  is a tag in the field. `allowNew` lets people type or paste values that
  aren't in the list. (FB-390)
- **TimeInput**: a time of day, `'HH:MM'` or null, beside DateInput. Limits can
  run past midnight; `seconds` asks for seconds. (FB-391)
- **TimeZoneSelect**: find a time zone by city or offset. It gives the IANA name
  and shows each zone's offset on a day you choose. (FB-391)
- Combobox takes `disabled`. (FB-391)
- **useShortcuts** binds keyboard shortcuts while a component is on screen, and
  **ShortcutsDialog** lists them, opened with `?` or Ctrl+/. People can turn
  single-key shortcuts off there. `shortcutText` writes keys as ⌘S or Ctrl+S.
  (FB-392)
- **DataGrid `cellSelection`**: people can drag, Shift+click or use the arrow
  keys to choose a block of cells, and copy just those. `onCopyCells` says what
  was copied. (FB-393)

### Changed

- **Dialog** keeps what people typed. Once a field in it has been typed in,
  Escape, a click outside and the X ask "Leave without saving?" first, and the
  browser asks on reload. Your own Cancel and Save still close it at once.
  Searches, ticks and choices don't count. `closeAnyway` turns it off. (FB-397)
- **The field you are in is yellow, not blue.** Text, number, date, search and
  code fields, Select, Combobox, MultiSelect and TimeInput (also while the list is open), and Checkbox,
  Radio, Switch, Slider and colour swatches show focus as GOV.UK's yellow
  (`#ffdd00`) round a near-black edge, in every theme and brand. Styled HTML
  content matches. Buttons and links keep the `focus` colour; ticked boxes keep
  `primary`. `fieldBox` carries the new look, so nothing to change in an app that
  uses it.
- CommandPalette and Collection bind their keys with useShortcuts, so an app's
  ShortcutsDialog lists them. (FB-392)
- QueryConsole results and DataPreview use `cellSelection`: Ctrl+C copies the
  chosen cells, where the console copied the whole row with headings. Its Copy
  row button is unchanged. (FB-393)
- ScheduleInput's time zone list shows offsets, puts this computer's zone near
  the top, and uses today's city names (Kolkata, Kyiv). (FB-391)
- **Labels and references fields edit in a MultiSelect.** Label suggestions show
  as a list while typing. The references box is now named after its field, not
  "Add to ...", which matters to tests that look it up by name. (FB-390)

## 0.69.0 (2026-12-25)

### Added

- **A time chart can cover the whole window** (FB-386). Report kit line and area
  charts take `x_min` and `x_max` (ISO times), so a gap shows as a gap and charts
  on one page line up. New rule on Patterns › Time window.

## 0.68.0 (2026-12-25)

### Fixed

- **Canvas's zoom button shows the whole of "100%"** (FB-385): the view controls are 40px wide, not 32px.

## 0.67.1 (2026-12-25)

### Fixed

- **AppLauncher and Notebook keep their buttons when the page redraws** (FB-384).
  The app tiles, and the add buttons between notebook cells, were rebuilt on every
  redraw, so a click or the keyboard focus on one could be lost.

## 0.67.0 (2026-12-25)

### Fixed

- **A network chart stays inside its frame** (FB-383). Its nodes are settled
  before it is drawn and the whole is scaled to the frame, with room at the right
  for the names, at any width. Long names end in "…" with the rest on hover.

## 0.66.0 (2026-12-25)

### Changed

- **SourceCollection fits its columns to the page** (FB-379). Spare room goes to
  the columns whose words were cut; when a list is a little too wide, the columns
  that can spare some give it, so the last column is not cut at the edge. Several
  tags in a cell stay on one line, whole, with "+5" for the rest. `DataGrid`
  columns take `wants` and `gives` for the same.
- **Stat, NavList and a tab row never cut words without a sign** (FB-380). A
  Stat's label, value and note wrap, a long NavList label takes two lines, and a
  `Tabs` row fades at the side where there is more to scroll to.

### Added

- **`Swatch outlined`** (FB-382): a ring for a colour that may match the page.

### Fixed

- **Network chart labels no longer overlap** (FB-381). Overlapping labels were
  hidden by where the nodes started, not where they settled.

## 0.65.0 (2026-12-24)

### Fixed

- **SourceCollection shows tags, dates and ids whole** (FB-378), up to 320px,
  including a cell with several tags.

## 0.64.0 (2026-12-24)

### Changed

- **SourceCollection measures its columns' words** in the page's font instead of
  counting letters (FB-377), so more columns fit, and a column with no values is
  as wide as its heading.

## 0.63.0 (2026-12-24)

### Fixed

- **SourceCollection shows whole names** (FB-375). Columns start as wide as the
  longest value on the page, the title up to 460px. A kind whose descriptor
  lists no action on rows no longer has an empty Actions column.
- **`appChart` shows the words of a column that names a word list** (FB-376),
  whatever the column's type.

## 0.62.0 (2026-12-24)

### Fixed

- **Values and names on dark charts** (FB-373) are plain light text. They had a
  thick white outline, because ECharts read the transparent background as light.
- **The axis name fix of 0.61.0 now works inside `Chart`** (FB-372).
- **Long axis labels keep their first letters** (FB-374), and a chart waits for
  the page's font before it first draws.
- **Report charts:** the value on the longest bar isn't cut off, names at line
  ends don't sit on each other, and small multiples have room for the key and
  each name.

## 0.61.0 (2026-12-24)

### Fixed

- **The name beside a report chart's vertical axis is always on the canvas**
  (FB-372). It was cut off beside short labels and drawn over long ones. Plots
  with a name there are a little narrower.
- **A Pareto chart writes 80% once**, on its axis.

## 0.60.0 (2026-12-24)

### Added

- **Markdown: words in another language** (FB-371). `[Bonjour]{lang=fr}` draws
  them with `lang="fr"`, so a screen reader says them properly (WCAG 3.1.2).

## 0.59.0 (2026-12-24)

### Added

- **BackdropClear**: wrap text that sits over a `Backdrop`. Each piece
  of text gets its own faded patch, so the pattern drops back behind the words.
- **High contrast is a setting of its own**: `useHighContrast()` returns
  `[on, setOn]` for a switch beside light and dark. It works over any brand and
  gives the brand back when turned off; before, choosing it replaced the
  person's brand. A saved `noodle-brand` of `contrast` still counts as on. The
  docs site, workspace and demo have the switch.

### Changed

- **RecordPage's tabs wait for every count** (FB-368), so none moves sideways
  under the pointer. Pass `activity={null}` while yours loads. When the tab
  asked for isn't there the first one opens, never an empty panel (FB-369).
- **A large report network stays clear of its key** in any row order (FB-370).
- **Map's tip can be pointed at** (FB-359). It stays where it appeared instead of
  trailing the pointer, waits a moment before it goes, and stays while the
  pointer is on it (WCAG 1.4.13). `onFeatureHover(null)` comes when the tip goes.
- **High contrast: menus, dialogs, tooltips and toasts have a drawn edge.** In
  dark they were black on black, with only a shadow to mark them.
- **The system's "more contrast" setting now wins over a saved brand**, until
  the person turns High contrast on or off themselves. Before, anyone who had
  ever chosen a brand didn't get it.
- Guidance: Empty, loading and error states says nothing already on the page moves when an answer comes. (FB-368)

### Fixed

- **Numbers and focus rings read on colour** (FB-321). HeatCell's number takes
  `textOn` its shade, which is now the full ramp colour, as on the crosstab
  chart; dark shades hid it (as low as 1.25:1). `textOn` goes to full black or
  white on a mid-tone, so it always reaches 4.5:1. The focus ring on a
  FlameGraph frame and on cut-off marking text takes the text's colour, not
  blue. `npm run audit:contrast` waits for a page to load and fails a blank one,
  which used to pass.
- **FormBuilder, FormSteps and CaptureForm show keyboard focus** (FB-321). The
  ring on the builder's outline, a step's box and the error summary was never
  drawn.
- **The Colour page opens again** (FB-321). It crashed on see-through pairs; it
  now uses the same check as `npm run tokens:check`.
- **Windows high contrast shows state again** (FB-320). In a Windows contrast
  theme a chosen radio, a switch's position, a slider's track, progress and data
  bars, and the active row of a Table or DataGrid were invisible. Tokens now take
  system colours there (`FORCED_COLORS`), chosen rows and toggles get an outline,
  popups get an edge, and charts keep their own surface so their text stays
  readable. Nothing changes outside that mode, and `tokens.json` is unchanged.
  `npm run audit:contrast` checks component pages in this mode.

## 0.58.0 (2026-12-24)

### Fixed

- `Chart`: a key that wraps onto more lines gets room of its own, and the chart grows by the same amount. It was drawn over the marks and the axis. Report kit: a key at the bottom clears the axis name. (FB-367)

## 0.57.0 (2026-12-24)

### Fixed

- `DocumentFrame`: in a narrow frame the details are cut before the title, and no longer run under the buttons. (FB-365)

## 0.56.0 (2026-12-24)

### Added

- `Announce`: says a line of text to a screen reader without moving focus, such as what a search found. (FB-364)

### Fixed

- `Table`: a screen reader hears the first match count, and hears "No rows match" when a filter leaves none. (FB-364)

## 0.55.0 (2026-12-24)

### Fixed

- `Chart` with `table="auto"`: a chart over time has its table, one row per moment. It had none, and no button for it. `ChartTableData` takes `order` for a first column of dates. (FB-363)

## 0.54.0 (2026-12-24)

### Fixed

- `AppLauncher`: choosing an app follows its link once, not twice, so leaving a page with unsaved work asks once. It uses the app's router (`NavigateProvider`), and Ctrl+click opens a new tab. (FB-360)
- `Select`, `Menu` and context menus: a long list stays on the screen and scrolls. Its last items were below the edge, out of reach. (FB-361)
- `Panel fit`: in a narrow panel, header actions that do not fit go on lines under the title. They were cut off, out of reach on a phone. `PanelHeader` takes `wrap` for the same. (FB-362)

## 0.53.0 (2026-12-24)

### Fixed

- `Chart`: the pointer can move onto a tip to read it, and Escape hides the tip without moving the pointer. `Map`: Escape hides its tip. (FB-359)

## 0.52.0 (2026-12-24)

### Added

- `CodeEditor` takes `tabStop`: false keeps it out of the Tab order, for a parent that opens it another way. (FB-356)

### Fixed

- `PermissionMatrix`: with many columns, the boxes no longer draw over the names they scroll under, and a focused box is never behind them. (FB-358)
- `Notebook`: Tab goes past a cell instead of into its editor, where Tab indents and stopped a keyboard user going on. Enter edits, as before. (FB-356)
- `Dialog`, `Drawer` and `ConfirmDialog`: focus goes back to what opened them, also when a field inside has `autoFocus`. It went nowhere. (FB-357)
- Report kit: a diverging percent stack draws each series in its own colour on both sides, reads `y_min` and `y_max` written in percent, and does not double "Share of" in its axis name. (FB-354)

### Changed

- `Canvas` and `PipelineGraph` whose nodes can't be moved: the nodes are one tab stop, not one each. Arrow keys go to the nearest, Page Down and Page Up to the next and the one before, Home and End to the first and last. (FB-355)

## 0.51.0 (2026-12-23)

### Added

- `useFormProblems`: a form whose submit stays live, listing what is wrong in an ErrorSummary and by each field. (FB-344)
- `AddPerson`: the "Add person" button of a members page, with the person, their role and Add. (FB-345)
- `ListInspector`: a list with the picked row's details beside it. (FB-346)
- `ChangeTag`: Added, Removed, Moved or Changed, each with its own icon. (FB-347)
- `ParsedInput`, `parseList` and `showList`: a text box over a list or number that keeps what is typed. (FB-348)
- `useListFilter`: a Table's search and one group filter, with the way to clear it. (FB-349)
- `useUndoable`: a toast whose Undo asks the server, then says it is back or why not. (FB-350)
- `useInstantSave`: settings that save themselves, for SaveStatus. (FB-351)
- `TimeWindowPicker`: the page's time window, how fresh it is and its refresh timer, joined up. (FB-352)
- `markingText(marking, caveats)`: a marking's words as `MarkingTag` shows them. (FB-343)

### Fixed

- `Checkbox`, `Switch` and `Radio` inside a Field are named by their own words, not all by the Field's label, and no longer share its id. (FB-353)
- `Markdown`: Copy code says when the browser refused the clipboard, instead of showing the tick. (FB-342)
- `MarkingTag` never cuts a long marking, so its caveat always shows: it wraps, or widens a table column that hugs its content. A Collection's grid makes its marking column as wide as the longest marking, and LineageGraph's nodes grow for one. (FB-343)

## 0.50.0 (2026-12-23)

### Added

- `RadioGroup` takes `label`, `items`, `info` and `description`: the same shape as Select, with its own legend. (FB-322)
- `Fieldset` takes `info`, a help topic beside the legend. (FB-336)
- `Truncated` takes `host`: cut text under a stretched link shows its tip from that link. (FB-338)

### Fixed

- Small buttons and segments are never narrower than 24px, so a one-letter segment ("R") meets the target size. (FB-337)
- Report kit network chart: the same data is laid out the same way every time, not from random places. (FB-340)
- Report kit network chart: the key shows the colours the nodes are drawn in, the network starts under its key, and a large network stays inside its frame. (FB-341)
- `NotificationList`: a cut body shows its full text when the row is hovered or focused, and is no longer an extra tab stop the pointer can't reach. (FB-338)

### Changed

- Guidance: a list of links on their own lines needs a 6px gap or more. (FB-339)
- Guidance: Data layer says when a page may look again on a timer; Workflow steps says a step with choices is a Dialog titled with the act. (FB-334, FB-335)

## 0.49.0 (2026-12-23)

### Added

- `Table`: when a search or filter matches nothing, "Clear search" (or "Clear filters", with `onClearFilters`) under the words, as the Empty states pattern asks. (FB-332)
- `Field`, `Panel` and `PageSection` take `info`, a help topic: the Info link sits after the name and outside it, so the label and heading keep their own names. (FB-333)

## 0.48.0 (2026-12-23)

### Added

- `SectionNav`: a long page of named sections with a list of them on the left that stays in view, marks the one being read and moves to a picked one. The Settings pattern asked for it and had no part. (FB-330)
- `CommandPalette` leads with "This page": the enabled buttons in the page header's and panels' `actions`, and RecordPage's menu, in their own words. Picking one presses the button. `usePageCommands` adds actions kept elsewhere; `pageCommands={false}` turns it off. (FB-331)

## 0.47.0 (2026-12-23)

### Added

- **SourceCollection:** a filter with more than 12 values opens a searchable
  list of tick boxes instead of a long menu (CAT, FB-327).
- **List `wrap`** (CAT, FB-328). Key/value lists: a long value wraps instead of
  being cut off, for inspectors.

### Fixed

- **SourceCollection:** date and time columns start wide enough to read
  ("23 September 2026, 14:33 UTC" was cut off before the time; FB-326).

## 0.46.0 (2026-12-23)

### Added

- **RecordSource `lacks`** and **ListResult `more`** (CAT, FB-325). A source that
  can't search, sort or count says so: SourceCollection leaves out the search
  box and sort buttons, offers each filter's declared values, says "More than 50
  events" and pages on until there is no more.

### Fixed

- **CommandPalette:** its scroll lock works under a strict CSP: the `<style>` it writes carries the page's nonce from `<meta name="csp-nonce">` (FB-324).

## 0.45.0 (2026-12-23)

### Added

- **Panel `padded`** (CAT, FB-317). 12px round the body, for a List, text or
  fields. New ds-lint error **`panel-padding`**: a List straight inside a Panel
  without it. An app with one fails its lint until it adds `padded`.
- **`DialogActions`** (CAT, FB-279). A dialog's buttons, written in the body
  and drawn in the footer, for a form that loads its choices or has steps. A
  submit button there submits the form it was written in.
- **`RagTag`** and `RAG_RATINGS` (CAT, FB-311). A red, amber or green rating in
  the report's own words, with an icon; on the Status vocabulary page.
- **Release numbers** (CAT, FB-126). `VersionTag`, `versionChange`,
  `nextVersions`, Timeline item `change`, and a pattern page: 2.0 is a new
  period, 2.1 an update to it.
- **SaveStatus for documents** (Causeway, FB-319). `unsaved`, `local`,
  `savedAt` and `onRetry`, and its place in the AppBar. `safeStorage` is
  exported, and its `setItem` returns whether the value was kept.

### Changed

- **Canvas view controls are one vertical stack, top right** (Causeway,
  FB-318), as Map's are; on PipelineGraph, Whiteboard and CampaignMap too. The
  outline opens to its left. 44px targets on touch.
- **SaveStatus "Saved" is green** (FB-319); only its tick was.

### Fixed

- **Builds on a Mac again**. `version.tsx` clashed with the `VERSION` file on
  disks that ignore case. It is now `VersionTag.tsx`; imports from `./ds` are
  unchanged.
- **The Drill-through page no longer says who to ask for access** (FB-250).
- **ds-lint `page-link` sees buttons inside another part's props** (CAT,
  FB-295). A page-opening Button in a Page's `actions` was missed.
- **ds-lint `page-link` lets downloads and organisation sign-in pass** (CAT,
  FB-295). A button that fetches a file (Download, Export, or `icon={Download}`)
  or starts a sign-in ("Continue with …") is an action, so it stays a Button.

## 0.44.2 (2026-12-22)

### Fixed

- **Form patterns are unicode-mode again** (FB-316). `validateDefinition`
  refuses a pattern the u flag refuses (`\p{Nope}`), as before 0.44.0 and as
  servers checking the same form do. `linearPattern` takes `{ unicode: true }`
  for that.

## 0.44.1 (2026-12-22)

### Fixed

- **NumberInput no longer looks disabled at its min or max** (FB-314). The
  stepper button disables itself there, and `fieldBox` greyed the whole field
  for any disabled descendant. It now dims only when the field's own control is
  disabled (`has-[:disabled:not(button)]`). Proven in `number-input.test.tsx`.
- **record/capture loads under plain Node again** (FB-315). Its import of
  `linearPattern` has the `.ts` extension, and a test loads it the way apps'
  Node tests do.

## 0.44.0 (2026-12-22)

### Security

Content somebody else wrote can no longer freeze or blank the page of whoever
opens it (Analysis Stack's security audit; tests in `hostile-input.test.tsx`).
- **Exports and copies** (FB-301, FB-309). `defuseCell` looks past leading
  spaces and control characters; `exportCsv` quotes fields holding `;` or a tab
  and defuses a formula after a `;`, tab or line break inside a value, for
  spreadsheets that split on `;`. QueryConsole's Copy row and Copy value are
  defused like DataGrid's copy.
- **Markdown** (FB-302). Closing marks are looked for within a budget, and
  quotes, lists, links and emphasis nest at most 32 deep; past that, marks show
  as typed. A table stops at 200,000 cells.
- **SafeHtml** (FB-303). An output's own styles stop applying past a budget; the
  content still shows. Selectors with `:has()` are not applied.
- **Whiteboard** (FB-304). `boardFromJson` refuses items whose points, line
  ends, colour, alignment or text can't be drawn; a board already saved with
  one draws without the bad part.
- **Terminal text** (FB-305). Overwrites and erases take time in proportion to
  the text.
- **Plotly arrays** (FB-306). A claimed shape is used only when it matches the
  data; a figure that can't be converted shows the output's next type.
- **Capture form and descriptor patterns** (FB-307). Matched in linear time, as
  RE2 does. **Lookaround and back-references are no longer supported:**
  `validateDefinition` refuses them, and a form already published with one
  leaves that check to the server.
- **Line diffs** (FB-308). Texts more than 4,000 edits apart show as all removed
  and all added, and DiffView says so.

### Added

- **ConfirmDialog `reason`** (CAT, FB-276). `reason` (or `{ label,
  description, required, minLength }`) asks why under the summary and passes
  the trimmed words to `onConfirm(reason)`. The button stays live: a missing
  or short reason is an error on the field, which takes focus. RecordPage's
  action confirmations now use it.
- **Panel, PanelHeader and PageSection `kind`, `code`, `status`** (CAT,
  FB-201). A block that holds one record says what it is: icon and kind word,
  the readable name, the id in mono, then its state.
- **ds-lint `access-request`** (warning; CAT, FB-250). Words that invite an
  access request: "Request access", "Ask … for access".
- **Outstanding work page** (CAT, FB-202, FB-203). The to-do filter on by
  default, finished rows that stay until the filter changes, one SaveStatus
  for a list that saves per row, a bulk change in a dialog, and the dashboard
  list that links in. SaveStatus, Saving changes and Actions and write-back
  point to it.
- **Sign-in help and passwords page** (CAT, FB-206). The order of a sign-in
  form, "Forgot your password?" where people reset passwords, and an
  administrator's reset dialog.
- **DateRangeButton** (CAT, FB-277). A range of days for a log, history or
  report: quick ranges beside a From and a To, applied together. Built on
  DateInput, so no new package. With `dayRangeLabel`, `inDayRange`,
  `DAY_RANGE_PRESETS` and `ANY_DATE`. Noodle's own workspace uses it, and
  `react-day-picker` is gone from its dependencies.
- **AccessEnding** (CAT, FB-278). The warning before an idle sign-out: the time
  left, Stay signed in and Sign out. Any close means stay. The countdown is
  announced on opening and at 60, 30 and 10 seconds. Words in
  `ACCESS_ENDING_WORDS`.
- **SourceCollection `query` and `onQueryChange`** (CAT, FB-221). A link or
  button outside the list can narrow it while it is on the page.
  `useListFilters` keeps the search, filters, compartments and sort in the
  address (`?q=`, `?<filter>=`, `?compartment=`, `?sort=`), and
  `listFiltersToParams` writes a link to a filtered list. The Records pattern
  says where related things go above a list.
- **IntervalSelect and Freshness `source`** (CAT, FB-216). "Every day", with a
  first item that takes the value from elsewhere and names it ("As its
  pipeline runs (every day)"). Freshness can say where its SLA came from. The
  Freshness page says what a list shows for a table with no target: nothing.
- **Levels** (CAT, FB-285). Every component page says whether the part is an
  atom, molecule, organism or template, and Foundations → Levels defines them.
  A test checks that a part is built only from its own level or lower.
- **AppShell `navTop`** (CAT, FB-130, FB-160). What heads the sidebar, above
  the scrolling list, in both layouts and in the drawer: a ContainerSwitcher.
  AppShell draws the padding and the rule under it, so an app needs no wrapper.
- **Street basemap for a region** (CAT, FB-105). `streetsStyle` now draws
  built-up areas, and on request the coast and borders from the tiles
  (`coast: 'tiles'`) and place names (`names`, as HTML, so no glyph server).
  Map applies a changed `style` and keeps its view and
  data, so an app no longer remounts it. The attribution names the ODbL. The
  Map page says how to build a regional archive from an OSM extract.
- **The chosen mark on a chart** (CAT, FB-103). `chosenMark` outlines the
  chosen mark and fades the rest to `CHART_FADE`; `ChartChoice` above the
  chart says what is chosen, clears it, and is the keyboard's way to choose.
- **Patterns › Drill-through** (CAT, FB-104): from a figure, mark or row to
  the rows behind it. Which surface opens, what the action is called, the
  filter list, chained drills, empty and withheld rows, keyboard order.
- **Patterns › Workflow steps** (CAT, FB-128): one button, dialog and verb per
  step, "Publish" kept for the step readers can see, and whose turn is next.
- **ds:lint `text-limits`** (CAT, FB-133, error). A page subtitle over one
  sentence or 80 characters, or a NonIdealState description over two sentences
  or 130 characters, fails. `long-text` warns on three or more sentences of
  running text on a screen.
- **ds:lint `component-in-content-style`** (CAT, FB-137, error). A Noodle
  component inside `noodle-content`, or in a DocumentFrame without
  `contentStyle={false}`, fails. The Content style and DocumentFrame pages say
  the same.

### Changed

- **PipelineGraph wraps tighter when it has to** (FB-312). Groups packed side
  by side could still be wider than the graph at 8 assets a row; it now
  measures its width and wraps at 6, 5, 4 or 3 until the graph fits at the
  zoom it opens at, so a big pipeline reads down the page with no sideways
  panning.

- **Nothing invites an access request or hints at what is hidden** (CAT,
  FB-250, FB-270; README rule 15). The `refused` words are now "Your access
  doesn't include it." and an ended access says to contact support, not an
  access manager. Guidance: what a person may not see reads as not found;
  a field policy hides is left out, and `withheld` is only for values people
  may know about; `_locks` and `locked` say what sets a field, never that the
  person may not edit, who gets `readOnly` with no locks.

### Fixed

- **A day that doesn't exist in a capture form** (FB-310). "1915-13-01" now says
  it must be a real date instead of throwing.

### Docs

- **Statuses in the docs and demo are StatusTags** (CAT, FB-281). About 60
  examples drew a coloured Tag with no icon. ds-lint `status-tag` now covers
  `src/design` and `src/demo` too.
- **DocumentFrame: text sizes for reading** (CAT, FB-139). Says what is 16px,
  what is 14px and that nothing is under 12px, which has held since 0.25.0.

## 0.43.1 (2026-12-22)

### Fixed

- **The time window helpers no longer need date-fns** (FB-313).
  `parseTimePoint`, `formatTimePoint` and TimeRangePicker do their time zone
  work with `Intl`, so apps take on no new runtime packages. A test now pins
  the packages the index may reach.

## 0.43.0 (2026-12-22)

### Added

- **layeredLayout `wrap`, `routes`; Canvas edge `via`; `viaPath`** (FB-312).
  Going down, a group's row with more than `wrap` nodes (default 8) wraps
  onto more lines inside its layer, so a pipeline with dozens of sources
  reads down the page instead of off its side. Lines leaving or entering a
  wrapped row run down the gap beside the node instead of through the nodes
  below it: the layout returns their corner points as `routes`, Canvas
  edges draw them through `via`, and PipelineGraph does both.

- **DashboardGrid, DashboardTile, dashboardLayout and moveTile** (Noodle gap
  review, FB-166). Tiles on a grid that follows its own width (4, 2 or 1
  columns) in source order. A tile has a heading that links to its detail,
  a refreshing spinner, a freshness footer, and keeps its own failures
  ("This tile couldn't be drawn", Try again). With `arrange`, people move,
  size and remove tiles from its menu by keyboard, and moves are read out.
  `dashboardLayout` reads a saved per-person layout back safely. New
  Patterns page "Dashboards": fixed or arranged, the variables bar, tile
  states and drill-down. The demo's work dashboards use the new tiles.
- **TimeRangePicker** (gap review, FB-165): one time window for a whole page.
  Quick ranges ("Last 1 hour", "Today so far") or typed from and to
  (`now-1h`, `now/d`, `2026-11-08 09:30`), a time zone, Earlier and Later by
  the window's length, Refresh and an auto-refresh rate. `useTimeWindow` keeps
  it in the URL (from, to, tz, refresh; Back undoes a change), `useAutoRefresh`
  runs the refresh and waits while the tab is hidden, and `timeWindow` helpers
  resolve, shift, label and serialise ranges.
- **Chart `onBrush`** (FB-165): drag across the x axis to pick a span; Chart
  calls back with its ends in axis values and clears the selection.
- **Pattern: Investigating a time window** (FB-165): when to use it, the
  steps from a wide view to a shared link, the parts, rules and what not to do.
- **TraceWaterfall** (FB-175). One trace as nested spans on a shared
  millisecond axis: collapse, the critical path drawn solid, failing spans
  marked with the status vocabulary, select to feed an inspector, treegrid
  keys, and a Table view of the same spans. With `traceCriticalPath` and
  `formatTraceTime`.
- **`Rota`** (beta) and **`resolveRota`** (Noodle gap review, FB-177): an
  on-call schedule. Layers of shifts, overrides on top and the final rota they
  resolve to (who gets paged), with a Now line, "on call now / next" and gaps
  shown as "No one". Times are ISO instants, shown in UTC. `onSelect` starts a
  swap or override. Types `RotaLayer`, `RotaShift`, `RotaSegment`, `RotaScale`.
  New pattern: Patterns → On-call swaps and overrides.

### Changed

- **ds-lint `page-link` covers Button and IconButton** (CAT, FB-295). A button
  whose only job is to go to another page is an error: use a Link, or crumbs
  for going back. Buttons that start or end something (New, Make, Create, Copy,
  Cancel, Discard, Sign) pass. The demo and this site follow it.

## 0.42.0 (2026-12-22)

### Added

- **DataGrid `rowHref`** (CAT, FB-296). As Table's: the title cell is a Link
  to the row's page; Enter on the active row or a click elsewhere on it goes
  there, Ctrl or ⌘ in a new tab. `onActivate` opens in place.
- **Lists of records are links** (CAT, FB-296). SourceCollection drew titles
  as plain text, so no record in it had an address: with the schema's `href`
  and no `onOpen`, each title is now a link. Collection does the same through
  `rowHref`, so a row is one focus stop. NotificationList items with `href`
  use the NavigateProvider's router. ds:lint `page-link` also fails
  `onActivate` and `onOpen` that call the router.

## 0.41.0 (2026-12-22)

### Fixed

- **A record's status always has its icon** (CAT, FB-291). A status option
  given only a label and an intent, as every ontology document gives them,
  drew a coloured tag with no icon, and a neutral one ("Closed") drew plain
  text. Record fields, board lanes, queue tabs and pickers now take the
  missing icon and colour from the status vocabulary, then the severity scale,
  then the option's category or intent. What the option gives itself wins.

### Docs

- **Patterns: SLOs and error budgets** (gap review, FB-178). The four numbers
  (target, attainment, budget left, burn rate) as a StatGroup, the burn-down
  chart with an even-spend line, and the burn-rate thresholds (SRE workbook
  multiwindow alerts) that turn it warning or danger. Built from Stat and
  Chart; no new component.

### Added

- **Help, onboarding and announcing** (FB-168). `HelpProvider`, `InfoLink`
  and `useHelp`: an Info link beside a heading or label opens a help topic in
  a non-modal panel on the right, which stays open while the person works.
  Topics are data in the app, so help works air-gapped. `FeatureBadge` marks
  a feature New (with its last day; it hides itself after) or Beta. Drawer
  takes `modal={false}` (no backdrop or focus trap; clicking the page leaves
  it open). New pattern page: Patterns → Help, onboarding and announcing.

## 0.40.0 (2026-12-22)

### Added

- **MenuItem `href`** (CAT, FB-294). An item that goes to a page is a real
  link: it has an address, opens in a new tab with a modified click, and a
  plain click or Enter uses the NavigateProvider's router. The user menu's
  "Your account" is the case for it.
- **Rows that open a page: one answer** (CAT, FB-273). Table and Link no
  longer disagree. A row that leads to something with its own address has a
  Link in its title cell, and Table draws it: `rowHref={(r) => address}`. A
  click elsewhere on the row follows the same link. `onRowClick` only selects
  a row or opens it in place. Button's guidance says where links go instead.
- **ds:lint `page-link`** (error). `onRowClick` or a MenuItem's `onClick` that
  calls the router fails: use `rowHref` or `href`.
- **Audit log pattern** (FB-170). Patterns › Audit log: when to use it, the
  steps, the parts and the rules for an app-wide "who did what, when, to
  what" page, built from Collection with an append-only schema, with Export
  CSV logged through DownloadProvider and marked by its rows. The demo's
  Fleet has a working Audit log fed by its own order changes.

## 0.39.0 (2026-12-22)

### Added

- **ds-lint `status-tag`** (CAT, FB-281). A success, warning or danger `Tag`
  with no icon fails: it is a status, so it is a `StatusTag` or
  `SeverityTag`. Solid counts, tags with their own icon and an intent carried
  by the caller's data pass. SchemaBrowser (Stale), SchemaReview, Collection
  (Over limit) and CampaignMap (gates) now follow it.
- **More status words** (CAT, FB-127, FB-280). `live`, `waiting`, `stopped`,
  `on-hold`, `locked`, `on`, `off`, `superseded`, `retired`, `stopping`,
  `building`, `built`, `late`, `missing`, `passed-with-warnings`,
  `sent-back`, `confirmed` and `up`, with aliases returned → sent-back,
  warn → warning, never → never-run, done → completed. `superseded` was an
  alias of `skipped-superseded` and is now its own word, labelled
  "Superseded". The Status page now says when to use `label`, that a coloured
  Tag is a status, and how a lifecycle mixes groups.
- **FlameGraph** (FB-176). A profile as nested frames (icicle or flame), width by share of the
  total: click or Enter to zoom, search greys the frames that don't match and says their share, and
  "Show as table" lists functions by self and total. Colours are the chart tokens: categorical by
  `group`, or the sequential ramp by self value.
- **Severity scale** (FB-171). `SEVERITIES` (critical, high, medium, low,
  info) with rank, intent, icon and chart tone in `SEVERITY`, `SeverityTag`
  (critical is solid), `severityRank` for sorting, `highestSeverity` for a
  summary, and `severityWord` with aliases (crit, major, error, warning,
  moderate, minor). On the Status vocabulary page.
- **Alert status words** (FB-172). A new `alert` group: firing, triggered,
  acknowledged, mitigated, resolved, silenced, snoozed, with aliases ack,
  acked → acknowledged, muted → silenced, alerting → firing.
- **Info intent** (FB-173). A teal-blue `info` intent apart from primary, so
  a notice no longer looks like the main action: tokens `info`, `info-hover`,
  `info-fg`, `info-text`, `info-soft` (a new `teal` ramp, contrast-checked in
  every brand; brands keep Noodle's teal unless they set their own). Callout,
  Toast, Tag, Stat, NotificationList and every intent map take it. Buttons,
  menu items and record actions take `ActionIntent`, which leaves info out.
- **Patterns › Incident response** (FB-164): when to open an incident, the
  six steps (trigger, acknowledge, update, mitigate, resolve, review), the
  parts each uses, rules and what not to do. Built on the severity scale
  (FB-171) and the alert words (FB-172). The Fleet demo has a matching
  Incidents list and record at `#/demo/incidents`.
- **Report chart kinds, batch 1** (FB-116): `chartOption` draws `funnel`,
  `pyramid`, `waterfall` (rises, falls and a total in meaning colours, from
  the new `tone` in `ChartSpecColors`), `treemap` and `sunburst` (`path`),
  `radar`, `gauge` (`max`), `boxplot` (with `boxStats`), `calendar` and
  `sankey` (`target`; a loop is refused with a reason). All pure and
  serialisable. The Chart builder page shows each, with when to use it.
  Proven in `chartSpec.more.test.ts`.
- **Report chart kinds, batch 2** (FB-116): `sparkline`, `pareto`,
  `bullet`, `slope`, `bump`, `control` (with `controlLimits`), `burndown`,
  `diverging`, `rag` (`statuses`), `riskmatrix` and `milestones`. Bar, line
  and area charts take `reference` lines, `bands`, a `movingAverage` (with
  `movingAverage()`) and a `secondaryAxis`. `ChartSpecColors` takes
  `diverging` and `reference` too. Proven in `chartSpec.more2.test.ts`.
- **Report chart kinds, batch 3** (FB-116): `tree`, `network` and `chord`
  (fixed layouts, loops allowed) and `multiples` (small multiples on one
  scale, `facetKind` line or bar). Words along x now keep the query's
  order in the report kinds. Proven in `chartSpec.more3.test.ts`.
- **`DataBar`** (FB-115): a value as a bar against its maximum, read as a
  meter ("Losses, 42%"), in an intent or a chart slot, with the value shown
  on request. The Layout docs no longer draw a bar by colouring Inline, so
  "layout parts take layout classes only" has no exception. Proven in
  `DataBar.test.tsx`.
- **Canvas for live causal maps (FB-090 to FB-096, Causeway).**
  - `initialFit`: `'auto'` (as before: fit, never below 40%), `'all'`
    (everything in view, for template previews) or `{ minZoom }` (FB-090).
  - `onCopy(ids)`, `onPaste(payload, at)` and `onDuplicate(ids, at)`: what
    onCopy returns travels with the clipboard, so app data the canvas
    doesn't know survives; the keys, `ref.paste` and `ref.duplicate` all use
    them, and returned ids are selected (FB-091).
  - `CanvasEdge.weight` (0 to 1, drawn 1 to 4 units) and
    `dashed: 'dotted'` for an unknown polarity (FB-093).
  - `CanvasEdge.flow` (`CanvasEdgeFlow`: `{ amount, tone, label }`): dashes
    running towards the effect, in a tone or a chart slot, as thick as the
    amount; still under reduced motion; read in the outline (FB-094).
  - Default node `shape` (`'box' | 'pill' | 'double' | 'inset'`, the ring
    follows it), `icon` and a group `tone` (chart slot 1 to 8) on the
    border (FB-095).
  - `CanvasNode.value` (`CanvasNodeValue`: `{ text, trend, fill, tone,
    flag, flagTone }`): level, trend arrow, a tank fill that animates under
    the duration tokens, and an outline plus words when held at a limit;
    read with the node's name ("Backlog, +9.9, rising, at capacity") and
    in the outline. `nodeValueText` gives the words (FB-096).
  Proven in `Canvas.live.test.tsx`.
- **Legend marks and `DataText` (FB-092).** Legend items take `mark`:
  `'line'`, `'dashed'`, `'dotted'`, an icon or `{ text }` (‖), with `color`
  now optional (`LegendItem`, `LegendMark`). `DataText series={1..8}` sets a
  word in a chart slot's colour, using new `--chart-text-1..8` tokens: each
  slot darkened (light) or lightened (dark) until it reads at 4.5:1 on every
  surface, in every brand. Proven in `Canvas.live.test.tsx`.
- **Page area surfaces: `surface-bar` and `surface-nav`.** The header (app
  bar, header navigation) and the side navigation get surfaces of their
  own, so the header, the sidebar and the page are three distinct levels.
  In light the header is a blue-grey tint (`blue.100`) and the sidebar the
  lightest grey (`gray.25`); in dark the header is a shade below the page
  (`gray.1000`) and the sidebar a step above it (`gray.900`). AppBar,
  AppShell's sidebar, the docs site and the workspace sidebar use them.
  Brands that don't set them get a header tinted with their primary colour
  in light and shaded in dark, and keep their panel colour for the sidebar.
  `fg`, `fg-muted`, `fg-subtle`, `primary-text` and `focus` are held on both
  in every brand and theme (584 pairs). New tokens in tokens.json; no names
  change. `surface-1` is now described as panels only.
- **Patterns → Navigation and page areas**: one header with one row; each
  level of navigation in one place; left is where to go, right is about
  what is open; how many of each (launcher, sections, pages, tabs, details)
  and where each goes; header or sidebar for sections; the surfaces of each
  area.
- **Canvas for causal loop diagrams** (FB-082 to FB-088, Causeway).
  Curved edges running both ways between two nodes bow apart by
  themselves, and an edge from a node to itself loops off its corner
  (`selfLoopPath`). `CanvasEdge.bend` bows a curved edge sideways; the
  selected edge shows a bend handle, and `[` / `]` bend it from the keyboard.
  `badge` puts a token-coloured disc near the arrowhead (or the middle or
  start) for polarity; a tap, click, or Enter on the selected edge calls
  `onEdgeBadgeActivate`. `delay` draws ‖ across the middle. `markers` are
  loop symbols (R1, B1): options in the node listbox, Tab-reachable and
  named, Enter calls `onActivate`, and selecting one highlights the nodes
  and edges in its `path`; they show on the minimap and in the outline.
  `renamable` renames a node in place (F2, or `onActivate` returning
  `'rename'`), saved through `onChange` or `onRename`. `onCreateAt` fires on
  a double-click or double-tap on empty canvas; return the new id and it is
  selected and opened for its name. On a coarse pointer or in comfortable
  density, edge hit paths, badges, shown ports, resize handles and markers
  are 44 px targets at any zoom, and a long press on empty canvas opens the
  context menu. The outline reads badges, delays and self-edges ("To Sales
  (+ positive, delayed)"). `edgePath` takes `{ bend }` and returns `at(t)`,
  `tangent(t)`, `normal` and `baseMid`; `bendAt` turns a point back into a
  bend. Proven in `Canvas.causal.test.tsx`.
- **LogoMark and Logo for products built on Noodle** (FB-089). `glyph` (a
  lucide icon, or a path on the 24-unit grid) goes on the same primary tile
  with the strand's stroke weight; `Logo` takes `name` for the wordmark.
- **Map `timeline`** (FB-027, beta): a slider under the map, with Play and
  Pause, that filters layers by a numeric time property (a year, or epoch
  ms). `mode: 'cumulative'` (default) shows everything up to the time;
  `'window'` only the `window` before it. It starts at the end of the range,
  so everything shows, and Play never starts by itself. Features with no
  time always show; `layers` picks which layers it filters; `value` and
  `onChange` let the app keep the time. A clustered layer of GeoJSON objects
  is filtered at its source, so the counts match what shows. On paper the
  slider becomes a line naming the time. Helpers `timelineFilter` and
  `inTimeline`. Proven in `Map.layers.test.tsx`.
- **Map `projection="globe"`** (FB-027): the world as a sphere when zoomed
  out, flat again as you zoom in; it can change at any time and survives a
  theme change. Proven in `Map.layers.test.tsx`.
- **Street detail from the app's own vector tiles: `streetsStyle({ tiles })`**
  (FB-027). The outline basemap plus water, buildings and minor and major
  roads from vector tiles the app serves (a `{z}/{x}/{y}` template or a
  TileJSON URL), from zoom 12, coloured from tokens and following theme and
  brand: major roads `fg-subtle` (4.5:1 on land everywhere), minor roads and
  rivers `line-strong`, water `surface-0`, buildings `surface-2`. Schemas
  `'openmaptiles'` (default), `'shortbread'` or your own source-layer names.
  A tile URL on another host throws, so nothing leaves an air-gapped
  install. Attribution: "Natural Earth" and "OpenStreetMap contributors". No
  glyphs, so no street names. Also `streetsStyleFrom`, `streetColors`,
  `sameOriginTiles`, `STREET_LAYERS`, `STREET_SCHEMAS`. Proven in
  `mapStyle.test.ts`.
- **Combobox for long and server-side lists** (FB-131): items take a second
  line (`detail`, matched by the filter) and can be `disabled` with a
  `disabledReason` shown in the list. `onSearch` hands each query to the app,
  which passes back only the matches (not filtered again), with `loading`
  ("Searching…", `aria-busy`) and `emptyText`. The chosen item stays shown
  when a new search leaves it out. Combobox has its own docs page; Select no
  longer says it is "not in the system yet". Proven in `Combobox.test.tsx`.
- **Members and sharing pattern** (FB-132): a page of who is on a thing, with
  Add person (Combobox and role) and "Who can see it: Private" (a Dialog,
  FB-186) in Page actions, a role Select per row, "All of its data" or "Not cleared for X" Tags, a
  warning Callout counting the gaps, and Remove behind a ConfirmDialog.
- **Saving changes pattern** (Noodle gap review, FB-162). A Patterns page that
  says which of three save models a panel uses (apply at once with SaveStatus,
  autosave with SaveStatus and LeaveGuard, explicit Save with LeaveGuard and,
  for collected changes, UnsavedChangesBar), what
  the person sees while saving and after a failure, and when the leave guard
  is on. LeaveGuard's docs no longer say an autosaving page has nothing to
  lose: it does while a save is pending or has failed.
- **Disabled, read-only or hidden** (FB-169): one pattern page with the rule
  for the whole app. Hide what a person can never do here, disable with the
  reason what something they can see is blocking, show read-only values as
  text with a lock, withhold values policy hides.
- **Button and IconButton `disabledReason`** (FB-169). With `disabled`, the
  button stays in the tab order (aria-disabled), ignores clicks and Enter,
  shows the reason on hover and focus and reads it as its description. A
  plain `disabled` button still uses native disabled.

### Changed

- **Block headers never count their rows** (CAT, FB-290). README rule 14: the
  title of a Panel, PanelHeader or PageSection is a noun and `actions` hold no
  count. The Panel and Page guidance contradicted itself (the Avoid list said
  no counts; the guidelines and the `actions` prop said counts go there) and
  now says one thing. Both headers warn in development when the title they
  draw counts rows; RecordPage's related lists no longer show a count.
- **ds-lint `panel-count`** (error, FB-290): fails a count in the title or
  actions of a Panel, PanelHeader or PageSection. Projects that count rows in
  a header fail on upgrade: use the noun alone.

- **Info looks different** (FB-173). The `info` status word and the `info`
  severity now use the info intent instead of neutral. The docs and demo
  callouts and toasts that carried news (not an action) moved from primary to
  info. Apps that put `intent="primary"` on an informational Callout or
  Toast should move it to `info`.
- **Panel headers and page actions** (FB-136): the Page and Panel guidelines
  say the main action goes in Page `actions`, a panel gets a header only when
  a page has more than one panel, and a count is never the only title.

### Fixed

- **Three pages that contradicted the rules** (docs; CAT, FB-273 to FB-275).
  Link's page agrees with Table: a row that leads to another page has a Link
  in its title cell. Panel and Foundations › Layout agree with Button: text
  buttons in a header are secondary. Principles and Content style say body
  text is 14px.
- **Canvas: two-way links between diagonal nodes (FB-082 follow-up).** A
  bend now moves square to the curve's middle, not to the chord, and the
  two ends slide apart along their sides, so A→B and B→A between nodes
  placed diagonally bow clearly apart instead of sliding along each other.
  Proven in `Canvas.causal.test.tsx`.
- **`Table` text `empty` no longer touches the edges** (CAT, FB-150). A string
  or number passed as `empty` was drawn bare, flush against the panel border
  with no padding, on about 70 CAT pages. It is now set in the table's own
  padding (`px-3 py-4`), small and muted. An element is still drawn as given.
  The Tables and Programme docs pass plain text now. Proven in
  `table.test.tsx`.

### Docs

- **Writing foundation page** (FB-174). One page for words: sentence case,
  button and menu labels, error and toast messages, confirmations, delete
  versus remove, empty states, and a pointer to Data formatting for numbers
  and dates. The writing rules from Typography and the copy table from
  Actions and write-back moved there; Typography's number rules, which
  disagreed with Data formatting on currency decimals, are replaced by that
  pointer.
- **Which message to use** (Noodle gap review, FB-163). A new Patterns page
  chooses between Field error, ErrorSummary, Callout, ErrorPage,
  MaintenanceBanner, Toast and NotificationList by scope (field, form, region,
  page, app) and lifetime (passing, until fixed, until read), with steps,
  rules and do and don't examples.
- **Patterns › Settings and admin** (FB-167): sections, when a section
  applies at once and when it waits for Save, the danger zone, and API keys
  that are shown once, copied and then only revoked, with a live demo built
  from existing parts.
- **Create, edit and delete** (Patterns, FB-161). One page for the resource
  lifecycle: which create to use (a dialog from the list, a dialog on the
  parent, steps, a form defined as data) and how hard a delete must be (Undo,
  a confirm, or typing the name), with links to the parts.

## 0.38.1 (2026-12-22)

### Fixed

- **ds-lint `list-controls-in-header`** (CAT, FB-272): a field inside a Dialog, ConfirmDialog,
  Drawer, Popover or Menu that a header button opens is no longer read as a list filter in the
  header. A search box or filter placed straight in `actions` still fails.

### Changed

- **UnsavedChangesBar guidance** (FB-271): put the bar after the Panel it saves, not inside it (a
  Panel clips, so a bar inside covered the Panel's last row). The example does the same.

## 0.38.0 (2026-12-21)

### Added

- **`UnsavedChangesBar`** (CAT, FB-271). For changes collected first and saved together: it shows
  while anything is unsaved, sticks to the foot of the scrolling area, leads with the named save
  (Confirm changes) and Discard changes (asks first), then the count.
- **PermissionMatrix `changed`** (CAT, FB-271). Marks each cell that differs from what is saved
  (tint, dot, and ", not saved" in its name). The docs add a Collect, then confirm example with
  UnsavedChangesBar and LeaveGuard.

### Changed

- The demo's Settings page uses `UnsavedChangesBar` in place of its own bar (FB-271).

## 0.37.0 (2026-12-21)

### Added

- **FormBuilder `previewWindow`, `FormPreview`, `useFormPreviewSender`** (CAT, FB-264). The
  preview opens in its own window and follows every change over a BroadcastChannel.
- **FormBuilder `allowExport`, `fieldSettings`, `fieldMark`** (CAT, FB-267, FB-268). Turn Export
  off; add the app's own settings to a field and a mark to the outline.

### Changed

- **FormBuilder is two columns** (CAT, FB-264): outline and settings; the inline preview, when on,
  goes below. `actions` lead the toolbar, with nothing pushed to the right (FB-266).
- **FormBuilder options are one box** (CAT, FB-265): the answer people pick is what the record
  keeps.
- **FormBuilder show-if** with nothing above it is a disabled setting, not a sentence (FB-268).

## 0.36.0 (2026-12-21)

### Changed

- **Containers in the sidebar** (CAT, FB-263). AppLauncher guidance now says
  when a short list of containers (a reader's projects) and a person's
  favourites belong in the NavList as heading groups instead of behind a
  ContainerSwitcher.

### Added

- **CardGrid `description`** (CAT, FB-262). A sentence about the card, not
  drawn on it: it shows in a tooltip when the card is hovered or focused and is
  the card's accessible description. The **meta line is never cut** now: it
  wraps. Guidance on the Card grid page. Cut-text tips (Truncated) also treat
  a `role="link"` element as the focus target.

## 0.35.0 (2026-12-21)

### Added

- **Notebook `onSelectionChange`** (CAT, FB-259). The selected cells' ids, in
  notebook order, whenever the selection changes, for actions on a range of
  cells (CAT's Save as template).

## 0.34.0 (2026-12-21)

### Added

- **Workspace `fileTree={false}`** (CAT, FB-258). No Files tab: the side bar
  opens on the app's first panel (a Palette of templates to drag into the open
  notebook), then Kernels. For apps whose documents open from elsewhere.
- **Palette: things to drag into a builder** (CAT, FB-257). A grouped,
  searchable list for a side panel. Each row drags with `dragType` and the
  item's id, and has an Add button (named "Add <name>") that does the same
  without a mouse. Rows show a name and an optional badge, never descriptions.
- **Notebook `drop`** (CAT, FB-257). Takes things dragged in from outside
  (a Palette): a drag carrying `drop.type` shows the drop line between cells,
  above the first, below the last and on an empty notebook, and the drop calls
  `onDrop(at, data)` with the index the new cells go at. `NotebookDrop` type.

## 0.33.0 (2026-12-21)

### Added

- **Downloads off: `<DownloadProvider off>` and `useDownloadsOff()`** (CAT,
  FB-251). For data that must never leave the page as a file. Inside it no
  Noodle download or export control is drawn (Collection and SourceCollection
  Export CSV, QueryConsole Export CSV, OutputView Download output, Notebook
  Download .ipynb, Workspace Download, Whiteboard Export JSON, LineageGraph
  Export image, LogViewer and Mermaid downloads, FormBuilder's Download in its
  Export dialog, FilePreview's Download and Open in new tab; file field links
  show their names as text), and `save` refuses anything that still asks.
  `useDownload()` gains `off`. `DownloadProvider`'s `onDownload` is optional
  with `off`.
- **ColourInput: a colour picker with its hex** (CAT, FB-224). A swatch that
  opens the platform's colour picker beside the hex value, typable and
  pasteable ('#rgb' or '#rrggbb', any case); `onValueChange` gets whole colours
  only, as '#rrggbb'. Nothing fetched, no inline styles. `toHex` reads a typed
  colour. The Theme builder uses it for every colour.
- **CardGrid `preview`** (CAT, FB-225). A card can draw a live preview in its
  thumbnail's place (a colour theme on a small page) instead of a picture:
  inert, hidden from assistive tech, cropped to the card. Example on CardGrid.
- **Stack `surface`** (CAT, FB-225). Paints the box in surface 0, 1 or 2 with
  body text in `fg`, so a region that sets a colour theme's tokens with `vars`
  shows the theme's own page background and text colour, not the page's.

### Changed

- **Report charts never colour alone** (CAT, FB-255, FB-256). A RAG strip
  draws a key of the statuses it shows, and bars coloured by a word list
  (`colour_by`) draw a key of the words, both in the word list's order, at the
  chart's foot and not clickable. `legend: 'none'` leaves the key off.
  `keySeries` and `keyLegend` build such a key for any chart whose marks are
  coloured one by one.

### Fixed

- **ScheduleInput's time box fits a 12-hour clock** (CAT, FB-232): "06:00 AM"
  was cut off in browsers set to a 12-hour locale.

## 0.32.0 (2026-12-21)

### Added

- **A table never runs off the page** (CAT, FB-241; Stuart: "This must never
  happen on any page"). When its columns can't fit, Table lets its hugging
  columns wrap, then shows the rows as cards, and goes back when there is room;
  `data-gave-way="wrap" | "cards"` says which. New `scroll` prop for raw data
  previews, which scroll sideways inside their own box (SchemaBrowser and
  DataPicker previews use it). Guidance on Table: fit at 1280px, about seven
  columns, merge values rather than add columns.
- **ds-lint `column-label`** (error, CAT, FB-242; Stuart: "Unlabelled columns
  must NEVER BE ALLOWED ANYWHERE"). A column `header` that is empty, null, or
  screen-reader-only text fails. Row actions are headed "Actions" in visible
  text (Button guidance updated). RunHistory, SourceCollection, SnapshotList
  and the demo now show their action and tick column headers. Apps that vendor
  this release will see it on their code.
- **ScheduleInput time zones** (CAT, FB-232). `timeZone` takes any IANA zone
  ('Europe/London'), and the next runs are read in it, clock changes included.
  `onTimeZoneChange` adds a searchable Time zone picker for schedules that
  store their own zone. `details={false}` leaves only the controls (an error
  still shows), for settings panels whose screens carry no explanatory text.
  `nextRuns` takes an IANA zone too.

### Changed

- **Field descriptions are rare** (CAT, FB-233). Field guidance: rewrite the
  label before adding a description; never explain a setting or put a link or
  button in one.

### Fixed

- **Table headers in report content** (CAT, FB-243; Stuart: "Table headers are
  weird buttons with borders"). Inside `.noodle-content`, the content style's
  button look (border, fill, control height) landed on a Table's sort header
  buttons. The content style now styles only unstyled buttons (no class), and
  the sort button says it has no border or fill.

## 0.31.0 (2026-12-21)

### Changed

- **One date style: absolute by default** (CAT, FB-240). The `timestamp`
  field kind, RecordPage's "Updated" line and RunHistory's Started column now
  show the moment in the one date style ("8 November 2026, 09:30 UTC",
  `formatDateTime`) instead of "3h ago". Relative time stays only where it
  means freshness or a feed: Freshness, LiveStatus, LiveProgress,
  SchemaBrowser's "Updated", NotificationList, CommentThread and activity.
  Data formatting > Dates and times now documents the design system's own
  helpers (`formatDateTime`, `formatDay`, `formatUtc`, `relativeTime`) and
  the rule: absolute in tables, property lists and page text; never mix
  relative and absolute in one table or panel; no hand-made formatters.
- **Every page has its own icon** (CAT, FB-226). Guidance on Page, AppShell and
  Iconography: a page's header icon is its sidebar item's (a detail page uses its
  list page's), and no two sidebar items in a product share an icon.
- **Graphs and flows run top to bottom** (CAT, FB-222, README rule 13).
  `PipelineGraph` and `LineageGraph` now put sources at the top and each step
  below what it is built from, with arrows from the bottom of one node to the
  top of the next. `layeredLayout` and `layoutLineage` take
  `direction: 'down' | 'right'` (default `'down'`); pass `'right'` to keep the
  old left-to-right result. `LineageGraph` keys: ↓/↑ walk downstream/upstream,
  ←/→ move along the row. Report kit: `sankey` is vertical and `tree`
  defaults to `orient: top_bottom`. The Flow docs' Sankey and tree run top
  to bottom.

## 0.30.1 (2026-12-21)

### Changed

- **Warning is a clear amber, not peach** (CAT, FB-220). The amber ramp now
  turns from yellow (light steps) to orange-brown (dark steps) at near-full
  chroma, instead of one muted orange hue. Light theme: warning tint
  `amber.100` at 80% (pale amber, was a peach mix of `amber.300`); dark theme:
  warning text `amber.200`. The warning fill, border, text and tint change
  everywhere they are used (Callout, Tag, Badge, Toast, highlights). Every
  contrast pair still passes (`tokens:check`).

## 0.30.0 (2026-12-21)

### Added

- **AppShell `navFooter`, `navCount`, `navCountLabel`** (CAT, FB-197). The
  person's own place at the foot of the sidebar and the drawer, outside the
  scrolling list: Notifications, the same in every app, with one count for
  everything waiting. It shows the sidebar even in an app with no pages of its
  own. `navCount` puts the same count on Open navigation and Show navigation,
  so it stays in sight when the sidebar is hidden or a drawer.

## 0.29.0 (2026-12-21)

### Changed

- **Notifications live in the sidebar, once** (CAT, FB-197). Guidance on
  AppShell and AppLauncher: no bell or count in the app bar, no counts on the
  launcher tiles, no notifications page per app. The AppShell example and demo
  moved their bell to `navFooter`.
- **ErrorPage and ResourceState can show a title alone** (CAT, FB-207). An empty
  `description` in your ruled words no longer leaves an empty paragraph: the page
  or panel shows only the title. Guidance on Error page: use it when there is
  nothing for the person to do, such as "You don't have access to this" in an
  app where access is only granted.
- **Panel headers carry no row counts** (CAT, FB-210). A Panel title is a noun
  that names the view, never "12 of 40 reports"; the actions slot holds
  filters and buttons, not counts. Guidance on Panel; examples on Panel, Page
  and Layout updated.

- **Table column `fit`: hug or fill** (CAT, FB-192). `fit: 'hug'` makes a
  column exactly as wide as its widest cell, never wrapped; `fit: 'fill'`
  shares the width that is left and wraps, with long ids and paths in mono
  columns breaking anywhere, so a table no longer runs past its container.
  Numeric, leading and trailing columns hug by default; the rest fill.
  Guidance on Table (when to hug, when to fill, when a fixed width or
  sideways scrolling is right) and README rule 11. SnapshotList, ReadSet and
  Notebook's variables table hug their short columns.
- **ListToolbar** (CAT, FB-205): the strip above a list for its search box and
  filters. Search first, on the left; filters and list actions on the right;
  wraps on a narrow screen. For lists that are not a Table, and for a search
  over several lists under the page header.
- **ds-lint `list-controls-in-header`** (FB-205): fails a TextInput, Select,
  Combobox, DateInput or QueryBar in the `actions` of a Page, PageHeader,
  StandalonePage, Panel or PanelHeader.

- **Search left, filters right, everywhere** (CAT, FB-205). README rule 12.
  Table's search strip is now ListToolbar (padded to line up with the cells).
  Collection's filter bar keeps search, count and live status on the left and
  moves the filter menus, quick filters, Clear, Columns and view controls to
  the right. Guidance on Table, ListToolbar, Panel and Toolbar: search and
  filters never go in a header.

## 0.28.0 (2026-12-21)

### Added

- **Cut text shows its full text** (CAT, FB-201). New `Truncated` (and
  `isTextCut`): wrap an element that cuts its text and, only when it is cut,
  hovering or keyboard focus shows the full text in a tooltip; hoverable, Esc
  hides it, cut text in nothing focusable becomes a tab stop. Text
  `truncate`/`lines` and Heading `truncate` do this by default (new `tooltip`
  prop to turn it off). Every Noodle part that cuts text now uses it (DataGrid
  cells and headers, CardGrid, List, Stat, Panel and Dialog titles, Select and
  menu items, PipelineGraph, Gantt, Diff, record fields, Lakehouse parts and
  more); the `title` attributes some used are gone. A test fails on any cut
  element in src/ds outside Truncated. Guidance on Tooltip and Text.

### Changed

- **Detail pages are one column** (CAT, FB-200). RecordPage no longer has a
  20rem side column: the outline, Properties and related records sit full
  width under the header, above the body, so long values (table names, paths)
  get the page's width. Guidance on Page, Columns and List: a detail page
  stacks every section full width, About first; Columns is for list-and-detail,
  editors and reading aids.
- **One look per button kind** (CAT, FB-188). A `Button` with no variant and no
  intent is now `secondary` (bordered), not filled grey. `variant="outline"` is a
  deprecated name for `secondary`. `minimal` is only for icon-only buttons and
  buttons inside a `Toolbar` (or `role="toolbar"`); a chosen state is `active`,
  never a switch between solid and outline. New ds-lint rule `button-kind`
  (error) fails `outline`, `solid` with no intent, and a text `minimal` button
  outside a toolbar. Apps that vendor this release will see it on their code.
- **Cancel is always secondary** (CAT, FB-187). The Button docs showed Cancel as
  `minimal` while ConfirmDialog drew it as `outline` and other parts mixed the
  two (one drew it solid). One rule now: Cancel, and any button that backs out
  of a dialog, form or confirmation, is `variant="secondary"` (bordered).
  Every Cancel in Noodle's parts (ConfirmDialog, TypedConfirm, PageStates,
  Workspace, record views, FormBuilder, QueryConsole, ConnectionTest,
  RunHistory, MermaidDiagram), the docs and the demo now uses it. New ds-lint
  rule `cancel-is-secondary` fails any other Cancel. Guidance on Button and
  Dialog.

## 0.27.0 (2026-12-21)

### Added

- **TemplateGallery `pinned`** (CAT, FB-189). A pinned template, such as
  "Blank report", leads the list under every category chip and gets no chip
  of its own; search still filters it. Guidance on the Template gallery page.

### Changed

- **Row actions are secondary** (CAT, FB-185). A text button in a table row is
  `variant="secondary"` (bordered), in its own column with a visually hidden
  "Actions" header. `minimal` is for toolbars and icon-only buttons. Guidance
  on Button, IconButton and README rule 4.
- **Who-can-see settings go in a Dialog** (CAT, FB-186): guidance on Dialog and
  SegmentedControl.

## 0.26.3 (2026-12-21)

### Fixed

- **Map without WebGL** (CAT, FB-159). A browser with WebGL switched off made
  MapLibre throw an uncaught error and left an empty frame. Map now shows
  "The map can't be shown in this browser" (NonIdealState) in its frame, draws
  no key or feature list, and calls the new `onUnavailable` so an app can
  offer the data as a table.

## 0.26.2 (2026-12-20)

### Added

- **List `label`** (aria-label) and **Popover `width`** (xs/sm/md/lg, capped
  to the room on screen) (CAT, FB-158). A labelled job list and a fixed-width
  popover no longer need a hand-built ul/li or max-w-[90vw].

## 0.26.1 (2026-12-20)

### Added

- **`echartsTheme` is exported** (CAT, FB-157), for ECharts that runs where
  `<Chart>` can't, such as a sandboxed report frame.

### Fixed

- `secondsWords(0)` reads "0 s", not "0 ms".

## 0.26.0 (2026-12-20)

### Added

- **`reportkit.appChart(colours, { columns, rows }, node)`** (CAT, FB-156).
  App charts outside reports (ops metrics, run durations, storage) draw any
  report chart kind from rows the app holds, with no hand-written ECharts
  option and no hand-built document.
- **reportkit NumberFormat `seconds`** and `secondsWords()`: 250 ms, 45 s,
  12 min, 3 h, 2 d.

## 0.25.1 (2026-12-20)

### Fixed

- **reportkit loads under plain Node again** (FB-155). `reportkit/options.ts`
  imported `../chartTheme` without `.ts`, so apps that run reportkit in Node
  tests failed with ERR_MODULE_NOT_FOUND. New test loads it as Node does.

## 0.25.0 (2026-12-20)

### Added

- **ds-lint `one-primary-per-region`** (error, FB-140, FB-154). Flags a
  second primary Button in one Page, PageHeader, Panel, Card, Dialog,
  Drawer, Sheet, Popover, Form, Toolbar or Callout, and any primary Button in
  a table column's `cell`. A dialog's `trigger` counts in the region around
  the dialog; either branch of a ternary counts once. Lint rules can now read
  a whole file (`FILE_RULES` in scripts/ds-lint.ts).
- **Button guidance** says where triggers, confirm openers and callout
  actions count.

### Changed

- **Accessible, scalable type scale** (Stuart, FB-151). Body text is now
  14px / 10.5pt (`text-xs`) and nothing is under 12px / 9pt (`text-2xs`):
  steps 12/14/16/18/24/30/40px, each with `pt`, rem and a use.
  **Breaking:** `text-3xs` and `Text size="3xs"` are removed (use `text-2xs`);
  every size grows, so check fixed-height layouts. New `MIN_TEXT_PX`,
  `TYPE_ROLES` (27 text roles, each a step and weight) and `Text kind`
  (`<Text kind="caption">`). ds-lint rule `type-scale-only` replaces the
  `no-arbitrary-font-size` warning and is an error.
- **Reading size for reports** (CAT, FB-152). `.noodle-content` with
  `data-reading` sets the body at 16px / 12pt; `DocumentFrame` does so by
  default (`reading` prop).
- **Chart text follows the browser text size** (CAT, FB-153). New
  `textScale()` and `chartFontSize(step)`; the ECharts theme scales its text,
  and the report donut total uses the scale.

## 0.24.0 (2026-12-20)

### Added

- **reportkit NumberFormat `bytes`, `bytesWords`**: sizes in binary steps
  (1.5 KB, 2.3 GB) for app charts of storage drawn through reportkit.
  Proven in `reportkit-data.test.ts`.
- **Button `variant="secondary"`** (CAT, FB-140): the named secondary action, an
  outline. Docs name three kinds: primary (one per region), secondary, tertiary
  (`minimal`); row actions are never primary.

## 0.23.0 (2026-12-20)

### Changed

- **Canvas** (FB-138, CAT): the zoom, fit, outline and shortcut controls sit
  in the top right corner, where Map has its zoom controls, not the bottom
  left. The outline opens under them on the right. PipelineGraph, Whiteboard
  and CampaignMap follow.
- **Callout stands out** (CAT, FB-135). After GOV.UK's notification banner
  and warning text: intent border all round with a 6px left edge, intent tint
  (new `BANNER` map), 20px icon, bold title, body in `fg`. Neutral stays plain.

### Fixed

- **ContainerSwitcher follows an `href` through the host's router** (CAT,
  FB-129). An item or action with only `href` used `location.assign`, so
  every switch reloaded the app. It now uses the nearest `NavigateProvider`,
  like `Link` and `NavList`, and falls back to `location.assign` without one.

### Added

- **CampaignMap** (FB-102, CAT): a campaign plan as a map of its decisive
  conditions, built on Canvas. Phases are columns as wide as their dates,
  lines of operation are lanes, each decisive condition is a card with a
  triangle in its status colour (key ones larger, with a heavy outline),
  arrows show what enables what and decision gates sit on the phase
  boundaries. Choosing one lights its enabling chain and fades the rest. The
  layout is the Stakeholder Ecosystem tool's campaign map. Docs page:
  Campaign map.
  A plan too wide to read at its fitted size is laid out compactly (less
  room either side of a card, empty phases narrow, phase names without
  dates) so it opens at about 72% or more, and is as tall as it needs (up
  to 1400px).

## 0.22.0 (2026-12-20)

### Added

- **`reportkit`** (FB-116): the report kit's browser chart engine moves into
  Noodle: the data engine (filters, grouping, aggregates, chart frames), RAG
  rules, and all 35 report chart kinds as Chart options from a node, its
  rows and the chart colours (`reportkit.chartOption`). Apps no longer
  write report chart options. Ported from CAT with its tests
  (`reportkit-*.test.ts`); docs page `report-charts`; README rule 10 says
  never hand-write an option.
- **HeatCell `colors`**: content with its own chart colours (a report in
  its colour theme) shades from them.

## 0.21.0 (2026-12-20)

### Added

- **`HeatCell`** (FB-124): a number in a table cell shaded by its size from
  the theme's sequential chart colours (cross-tabs, pivots). Proven in
  `HeatCell.test.tsx`.
- **Columns `divided`** (FB-123): a rule between the columns once side by
  side, so no app draws borders on Columns.Main or Columns.Side. Proven in
  `Layout.test.tsx`.

## 0.20.0 (2026-12-20)

### Added

- **Protective-marking colours, not intents** (CAT, FB-101: SECRET must not
  look like danger red). New tokens `--marking-{official-sensitive,secret,
  top-secret}` and `-fg` (Tailwind `bg-marking-secret` etc., `marking` in
  tokens.json), the same in every theme, brand and print. They are the MOD.UK
  Design System colours that match the traditional paper colours:
  OFFICIAL-SENSITIVE bright-grey `#becdd6`, SECRET muted-pink `#fa7699`, TOP
  SECRET bright-yellow `#ffc600`, each with `#0b0c0c` text (7.5:1 or more;
  `tokens:check` now checks them). OFFICIAL stays neutral. `MarkingBanner`
  and `MarkingTag` draw those levels in their marking colour, so danger red
  is left for destructive actions. `markingTone(marking)` gives the colour; a
  scheme level takes `tone` to pick one or `tone: null` to keep its intent;
  `intent` on the banner or tag still overrides. Also exported:
  `MARKING_SOLID`, `MARKING_TONE`, `MARKING_TONE_ICON`, `MarkingTone`. Print
  contract rule 3 updated. Proven in `MarkingBanner.test.tsx` and
  `tokens-contract.test.ts`.

### Added

- **`text` on the layout parts, `BoxText`** (FB-118): `text={{ size,
  tone, weight, mono }}` sets the type of a whole Stack, Inline, Grid or
  Center from Text's scale (a meta line, a block of help), so no app puts
  type classes on a layout part. Proven in `Layout.test.tsx`.
- **TextInput and TextArea `mono`** (FB-117): monospace for values typed as
  code (identifiers, keys, cron, SQL).
- **`LiveProgress`** and its wording helpers (FB-119): background work live
  on the page, with steps, progress, a counting clock (from ClockContext),
  last checked / next look and the reason when it fails; compact for lists.
  Proven in `liveWords.test.ts`.
- **PermissionMatrix subject `href`** (FB-120): the row's label links to
  the subject's own page. Proven in `PermissionMatrix.test.tsx`.
- **Downloads docs: "Record once"** (FB-121): bytes the server already
  recorded as it served them go to `saveBlob`; files the page makes go
  through `useDownload`.
- **Workspace `keepMounted`** (FB-122): each document drawn once and kept
  mounted while its tab moves between splits, so a notebook keeps its
  kernel channel, outputs and edits. Proven in `WorkspaceSplit.test.tsx`.

## 0.19.0 (2026-12-20)

### Added

- **Tab completes in CodeEditor and Notebook code cells.** CodeEditor's new
  `tabCompletes` opens the completion list after a word character or a
  trigger, as Jupyter, VS Code and Sublime do, and takes the selected item when
  the list is open; elsewhere Tab still indents. Notebook turns it on in code
  cells and takes `completeTriggers` (notebook-wide and per cell type), so an
  app can open completions on quotes, `$` or `[` for table and column names.
  Proven in `CodeEditor.test.tsx`.

- **CodeCompletion `boost`** (-99 to 99): keeps the app's ranking among
  items that match the typed text equally well, which otherwise sort by label
  (so keyword arguments can come before built-ins). Proven in
  `CodeEditor.test.tsx`.

- **`SaveStatus`** (FB-111): the quiet sign beside settings that apply at
  once: "Changes apply at once", "Saving…", "Saved", or an alert "Not saved:
  <reason>". Proven in `SaveStatus.test.tsx`.
- **`Video`** (FB-112): an app's own videos in the native player with
  WebVTT captions on by default; same-origin and blob: sources only. Proven
  in `Video.test.tsx`.
- **Grid `tracks` and `stackBelow`, `gridTracks`** (FB-113): unequal
  columns from shares, 'auto' and a width scale (6 to 28rem), so no app
  writes `grid-cols-[…]`. **Stack `height` and `minHeight`** (FB-114): a
  pane height scale (16 to 40rem, tall 70vh). Layout docs gain a "never
  invent a size" guideline naming the part for each layout. Proven in
  `Layout.test.tsx`.
- **SafeHtml and sanitiseHtml `plainLinks`** (FB-110): links out of the
  output become their text and address, for read-only documents. Proven in
  `SafeHtml.test.tsx`.
### Docs

- FB-103 (chart selection), FB-104 (drill-through pattern) and FB-105
  (offline street basemap) recorded as Open.

## 0.18.1 (2026-12-20)

### Fixed

- **Select keeps one width whatever is chosen** (CAT, 20 Dec 2026: a dialog
  grew sideways when a long option was picked). Outside a Field the trigger
  is as wide as its widest label or placeholder, never as wide as the current
  value, so the row, table column or dialog around it doesn't move when the
  value changes; a value wider than the room it has is cut with an ellipsis
  (`max-w-full`). The widest label is copied into CSS generated content, so
  it is not in the page's text or the accessibility tree. Proven in
  `Select.test.tsx`.

- **A Select in a Field fills the field**, as TextInput does, so a dialog's
  form lines up in one column instead of each Select being as wide as its
  value (CAT: "the modal has not been designed correctly to form around fixed
  width page elements").

- **Dialog and ConfirmDialog are pinned by their top edge** (10% of the
  viewport, at least 2rem down) instead of centred, so a dialog whose content
  grows or shrinks (a field shown, a list filtered, an error) changes at the
  bottom and nothing the person is looking at moves.

- **Dialog bodies wrap long unbroken text** (URLs, hosts, ids, keys) with
  `overflow-wrap: anywhere`, so it can't push past the dialog's width;
  ConfirmDialog's body scrolls when tall, as Dialog's does. The Dialog and
  Select docs now say how to use them in a form: actions go in `footer`,
  fields fill the width, the width is fixed and nothing overflows.

## 0.18.0 (2026-12-20)

### Added

- **Counts on the app launcher, and `CountBadge`** (CAT: jobs waiting for
  each role). `LauncherApp` takes `count` and `countLabel`: the tile shows a
  badge and says the count in words ("Soup, 3 jobs waiting"); when any app
  has one, the 9-dot button carries the total and its name says it ("Switch
  app, 5 waiting", worded by the new `countLabel` prop of AppLauncher).
  `CountBadge` is that badge on its own (strong over an icon, soft in a row,
  99+ past 99, hidden at 0, aria-hidden so the control's name carries the
  meaning); NavList's row count now uses it, and Button
  and IconButton take `count` to wear it on their corner. Proven in
  `AppLauncher.test.tsx`.

## 0.17.0 (2026-12-17)

### Added

- **`ref` and `vars` on the layout parts and Text** (FB-081). Stack,
  Inline, Grid, GridItem, Center, Columns (and its columns) and Text take a
  React 19 `ref` prop, for an editor mounted into the element or measuring
  it, and `vars={{ '--w': '42%' }}`, CSS custom properties set through the
  CSSOM, which a strict CSP allows where a style attribute isn't: read them
  in classes (`w-(--w)`) or let a colour theme's tokens cascade inside.
  `useCssVars(vars, ref)` does the same for an app's own element. Proven in
  `Layout.test.tsx`.

- **Frame `srcDoc` and `frameRef`** (FB-081). Frame shows a page from an
  HTML string (an analyst's custom view) as well as from `src`; with the
  default sandbox its origin is opaque, and allow-same-origin with
  allow-scripts on srcDoc warns in development as it does for same-origin
  `src`. `frameRef` hands out the iframe for postMessage. Proven in
  `Frame.test.tsx`.

- **PipelineGraph `height`** (FB-081): a fixed height in px, so an app
  needn't wrap it in a sized element. Proven in `PipelineGraph.test.tsx`.

## 0.16.0 (2026-12-17)

### Added

- **Layout primitives: Stack, Inline, Grid, GridItem, Center** (FB-080).
  Stack is a column, Inline a wrapping row, Grid equal columns per
  breakpoint (`cols={{ base: 1, lg: 2 }}`, or `fit` for as many as fit),
  Center fills and centres. Every gap and padding is a step of the spacing
  scale (`gap`, `pad`, `padX`, `padY`), `as` picks the element (a `ul`/`ol`
  keeps its list role with no bullets), and `className` is layout only, so
  apps never write flex and gap classes by hand. Proven in `Layout.test.tsx`.

- **Columns: a main column and a side column of a standard width** (FB-078).
  `<Columns side="end" sideWidth="md" stackBelow="lg">` with `Columns.Main`
  and `Columns.Side` (also exported as `ColumnsMain`, `ColumnsSide`). Side
  widths are 16, 22 or 28rem, so pages line up; below the breakpoint they
  stack in reading order (`stackOrder` moves one first visually). A Side
  with a `label` is an `<aside>`; `sticky` keeps it in view while Main
  scrolls. Not resizable (that is SplitPane). Proven in `Layout.test.tsx`.

- **Text, Heading, VisuallyHidden** (FB-080). Text is a run or paragraph in
  a type step (`size`), a `tone` (muted, subtle, danger…), `weight`, `mono`,
  `numeric`, `wrap` (`pre`, `anywhere`), `truncate` and `lines`; with no
  props it inherits. Heading sets its outline `level` and its `size`
  separately. VisuallyHidden is read but not drawn (`focusable` for skip
  links). Proven in `Text.test.tsx`.

- **Identifier** (FB-077): a long machine value (id, SHA-256, commit, path)
  in mono, wrapping anywhere, with a one-click Copy and an optional `short`
  form whose full value stays in the accessible name, the tooltip, the copy
  and the printout. `href` makes it a link. Proven in `Identifier.test.tsx`.

- **StandalonePage** (FB-076): the page template for pages outside the
  shell (sign in, consent, signed out, account pages, a fatal error before
  the app starts). One card centred on the canvas, top-aligned and scrolling
  when it doesn't fit, under a non-sticky marking banner (and a print-only
  one at the bottom); `product`, `title` (the only h1), `width` sm/md/lg,
  `loading` (inert body, spinner), `problem` (danger Callout), `footer`;
  focus starts on the first field. Proven in `StandalonePage.test.tsx`.

- **Form and Fieldset** (FB-080). Form stacks its fields, turns submit into
  `onSubmit(event, values)` (the page's own submit prevented unless
  `native`), writes `hidden={{ csrf }}` as hidden inputs and routes server
  `errors` to Fields. Fieldset groups fields under a legend with a
  description and can disable them all. Proven in `Form.test.tsx`.

- **Image** (FB-080): a same-origin picture (CardGrid's rule) with `alt`,
  `fit`, `aspect`, `width`, `rounded`, `bordered` and `caption` (a figure).
  Another host, a script URL or a failed load draws a placeholder named by
  the alt text. Proven in `Image.test.tsx`.

- **Board and EventTimeline** (FB-080, beta): read-only views for reports.
  Board is columns of cards with headings and counts (for a board people
  drag on, Collection's board view); EventTimeline is an ordered list of
  events with dates as text (`when`, plus `dateTime` for a `<time>`).
  Proven in `Board.test.tsx`.

- **ErrorSummary: problems that aren't fields, a warning tone, no focus
  steal** (FB-079). A `FormError` may have `onShow` instead of `id`: it is a
  "Show" button named by the message, and the app brings the problem into
  view. `title` can be a function of the count, `intent="warning"` is for
  problems that only stop publishing, and `focusOnChange={false}` makes it
  a polite region that never takes focus (editors that re-check as you
  type). `id` problems behave as before. Proven in `ErrorSummary.test.tsx`.

- **List: `gap`, `horizontal` and `divided`** (FB-080) for plain lists, so
  layout lists (tags in a row, rows with rules) use List.

## 0.15.0 (2026-12-10)

### Breaking

- **Frame's default sandbox is now `allow-scripts`** (was `allow-scripts
  allow-same-origin`), from the vulnerability scan. The framed page's origin
  is opaque by default, so its scripts can't reach the app's cookies, storage
  or page; auto-height still works. Content on another origin that needs its
  own cookies or storage: pass `sandbox="allow-scripts allow-same-origin"`.
  In development Frame warns when scripts and same-origin are both allowed on
  content from the app's own origin (blob: URLs included), where the page
  could remove its own sandbox. Proven in `Frame.test.tsx`.

## 0.14.0 (2026-12-10)

### Security

- **ECharts 6.1.0, pinned exactly** (FB-074, GHSA-fgmj-fm8m-jvvx /
  CVE-2026-45249). ECharts before 6.1.0 put a Lines series item's `name`
  into the HTML tooltip unescaped when no formatter was given; Noodle
  pinned `^5.6.0`. Now `"echarts": "6.1.0"` (with zrender 6.1.0, both
  Apache-2.0). As defence in depth, `Chart` (so OutputView, ChartBuilder
  and plotly outputs too) gives every `lines` series without a
  `tooltip.formatter` of its own (or a chart-wide one) a formatter that
  escapes the name, "from > to" and value, with no markup of its own.
  Proven in `chart-tooltip-xss.test.tsx`: real ECharts with Noodle's theme,
  a `<img onerror>` series name, item name, Lines name and Lines
  from/to name each reach the tooltip as text, with no `img` element.

### Added

- **PipelineGraph: turn off or replace the asset panel** (FB-073).
  `panel={false}` keeps selection, lineage and `onSelectedChange` but draws
  no panel. `renderPanel={(asset, { close, select }) => …}` puts the app's own
  inspector in the panel's frame, which keeps the asset's name, Close (focus
  back on the asset) and Enter moving focus into it. Proven in
  `PipelineGraph.test.tsx` (selection, focus, close, axe).

- **Disclosure** (FB-065). `Disclosure` is a collapsible section on a real
  `<details>`: title, `count`, `meta`, `open` / `defaultOpen` /
  `onOpenChange`. It prints open (it opens on beforeprint and base.css prints
  a closed body where `::details-content` is supported), and with an `id` it
  opens when the #fragment names it or something inside it;
  `openDisclosure(id)` does the same for hash-routed apps.
  `DisclosureGroup` adds Expand all / Collapse all. Proven in
  `Disclosure.test.tsx`.

- **CardGrid** (FB-066, beta): picture cards for galleries and catalogues, each one link with a lazy, same-origin thumbnail (placeholder when missing, refused or failed), title, meta line, tags and marking, with arrow-key grid navigation; `sameOriginImage` is its URL check; Collection gains a `gallery` view (`thumbnail`, `thumbnailAspect`) with the list's search, filters and count.

- **SegmentedControl and ToggleGroup** (FB-067): one-of-a-few joined buttons and several-of-many filter chips with counts and Clear, on Base UI Toggle Group; NotificationList's All / Unread and Collection's quick filters now use them (one tab stop, arrow keys between choices).

- **useFilePicker, UploadButton, DropZone** (FB-068, beta): the file picker without a field, a Button that opens it, and a drop target for any panel (checks `accept` on drop, announces what was added); `queueFiles` turns picked files into UploadQueue items. FileInput and Workspace now share the picker and the files-only drag test.

- **CodeBlock** (FB-069, beta). Read-only code or text with Copy (clipboard,
  announced), a Wrap toggle, optional line numbers (not copied, not read
  out) and a max height; highlighting built in for Markdown, JSON and shell,
  or the app's CodeEditor tokenizer. Plain DOM with token classes: no
  CodeMirror, no inline styles, prints in full. Proven in `CodeBlock.test.tsx`.

- **Report print contract** (FB-070): DocumentFrame's body now carries `.noodle-content` (opt out with `contentStyle={false}`; plain HTML in an existing frame changes look); in print, figures, details, pre and quotes inside `.noodle-content` stay whole where they fit, a table caption stays with its table, and `<details>` print open by CSS; TOKENS-CONTRACT.md gains a numbered print contract for server-side PDF renderers (checked against base.css by a test) and lists what it doesn't cover (margin-box headers, page numbers), plus stable `line-field` and `*-fg` semantic names.

- **Slider and RangeSlider** (FB-064, beta), on Base UI Slider: min, max and step, or `values` (a label per step, such as dates) shown beside the label and read out as `aria-valuetext`; marks; Home, End, Page Up and Page Down; `onValueCommitted` for heavy work; and on Slider an optional Play / Pause that steps through time, never starts by itself and stops when the slider is moved. Proven in `Slider.test.tsx` (keys, play, range, form, axe).

- **DiffView takes a unified diff** (FB-071). A `DiffFile` can be
  `{ path, patch }` instead of `{ path, before, after }`: each `@@` hunk is a
  block that collapses from its header, "n unchanged lines" sits between
  hunks, line numbers come from the hunk headers, split and inline both work.
  New per-file `status` (`modified | added | removed | renamed | binary`,
  read from the patch headers when left out), `oldPath` ("from …") and a
  `header` slot. A malformed patch shows an error in its file and never
  throws. Helpers `parsePatch`, `splitPatch` (whole `git diff` output),
  `patchStats`, `patchGaps`. Proven in `patch.test.ts` and `Diff.test.tsx`.
  Note: `DiffFile.before` and `.after` are now optional in the type; code that
  reads them from a `DiffFile` needs `?? ''`.

- **Map layers** (FB-027, beta). `Map` takes `layers`: `areas` (a
  choropleth joined on id, or analyst shapes with a value or category),
  `points` (colour by category in term order, circle area by value,
  clusters with HTML counts), `lines`, great-circle `arcs` (across the
  antimeridian) and `heat`. Each gets a key bottom left (bands, No data,
  categories and Other, proportional circles at the maximum and a quarter,
  widths, a Fewer to More ramp) with a switch per layer. Areas class in
  quantile (default) or equal intervals, 1 to 9 classes; repeated breaks are
  dropped; labels read "under X", "X to Y", "Y and over", and one value is
  shown as itself. Colours come from the chart tokens (OKLab mixes between
  tokens past 7 classes); marks are ringed or cased in `fg-subtle`, measured at
  3:1 or more on land and sea in every brand and theme, High contrast
  included. Helpers `classBreaks`, `valueBands`, `rampColors`,
  `categoryColors`, `greatCircle`, `arcsOf`, `layerKey`, `buildLayer`,
  `parseHit`. Proven in `mapLayers.test.ts` and `Map.layers.test.tsx`.
- **Map hover, selection and controls** (FB-027). `onFeatureHover(hit | null)`
  for every Noodle layer; selection by hit id (`place:`, `pt:`, `pts:`,
  `link:`, or a layer's own prefix such as `shape:`) with `selected` and
  `onSelect`, from a click or from a keyboard feature list (Tab past the map,
  arrows, Enter). `zoomButtons={false}`, `scaleBar` and `fullscreen`. In
  print the buttons and the feature list are hidden; keys and attribution
  stay. Not yet: timeline slider and globe.
- **Workspace splits** (FB-072). The document area splits into up to four
  groups (2 × 2) side by side or stacked, each with its own tab strip and
  shown tab: Split right / Split down (Alt+\, Alt+Shift+\, the Documents
  menu or a tab's menu on right-click or Shift+F10) open a second view of
  the same document; Ctrl+Alt+→/← moves a tab between splits; drag a tab to
  another strip, or to a split's edge for a new split; F6 / Shift+F6 move
  focus between splits (the focused one has a ring); Alt+Shift+W closes a
  split, its documents joining its neighbour; "Open to the side" in the
  file actions. Resizable dividers. A document in two splits is one
  document (one dirty marker, one save; closing one view doesn't ask). The
  layout is data: `layout` / `onLayoutChange` (or kept under `autoSaveId`),
  with `reconcileWorkspaceLayout` and the other `workspaceLayout` helpers to
  save, restore and check it. Narrow screens show one strip, the layout
  kept. `renderDocument` gains a second argument, `{ group, views }`
  (existing one-argument functions still work). Proven in
  `WorkspaceSplit.test.tsx`.

### Changed

- **ECharts 5 to 6** (FB-074), what an app may see:
  - *Theme*: ECharts 6 moved the legend's default to the bottom; Noodle's
    theme sets `legend.top: 0`, so a legend with no position stays above
    the plot as before (an option's own `bottom` still wins). Colours,
    axes, tooltip and type all come from Noodle's theme, so they are
    unchanged; anything an option sets that the theme doesn't (toolbox,
    `dataZoom` handles, `visualMap` defaults) now takes ECharts 6's
    defaults. `grid.containLabel` still works (the full `echarts` import
    installs its legacy layout); ECharts 6 prefers `grid.outerBounds`.
  - *Tooltip*: no change from Noodle's side (theme and `confine` as
    before); ECharts 6.1 escapes Lines names, and Lines series get Noodle's
    escaping formatter (above). Apps with their own `formatter` must
    escape data in it themselves, as before.
  - *aria*: none. Chart still sets `aria.enabled` and uses `label` as
    `aria.label.description`, which ECharts 6 writes as the canvas'
    `aria-label` as 5 did.
  - Apps that import `echarts` themselves must move to 6.1.0 too (one copy
    in the bundle).

- `Map`: hover and click are found with one query over every Noodle layer
  (top-most wins) instead of per-layer listeners; `onFeatureClick` gets the
  hit as a third argument, and `MapLayer` also takes a `layers` id. The
  choropleth and points ring in `fg` when selected.

### Fixed

- **Markdown drops HTML comments** (FB-075). `<!-- … -->` renders as nothing,
  as in Jupyter and nbconvert, in Markdown, Notebook Markdown cells and
  MarkdownDocument: a comment block (a line starting `<!--` through the line
  holding `-->`, or to the end if unclosed) and inline comments, across lines
  too; comments in code spans, fences and after `\<` stay as typed, and the
  source keeps them. Code no longer draws ligatures: `font-mono`, `code`,
  `pre`, `kbd`, `samp` and CodeEditor turn off `liga` and `calt`, so `<!--`,
  `-->`, `->` and `!=` show as typed. Proven in `Markdown.test.tsx` and
  `codeFont.test.ts`.

## 0.13.0 (2026-12-07)

### Added

- **Workspace page template** (FB-043, beta). The page an analyst works in:
  a file browser in a resizable side bar (Tree: New notebook, New folder,
  Upload through FileInput or by dropping files on a folder, Download through
  the download hook, Rename, Move by drag or keys, Delete with a confirm and
  Undo, a filter), open documents as tabs (a dirty marker, close asks when
  unsaved with Save and close, reopen the last closed, ← → on the tabs and
  Ctrl+Shift+] / [ anywhere, Alt+W, Alt+Shift+T), a header with a
  MarkingTag per compartment and the highest as the MarkingBanner, the state
  (starting, running, stopping, stopped) with Start and Stop (asks), and
  "Stops when idle in 25 min" with Keep running; a Kernels list with
  Restart and Shut down (asks); slots for the app's side bar panels, header
  actions and status bar. The app owns every file, tab and kernel; every
  action is a callback. Helpers `workspaceNameProblem` and
  `workspaceDescendants`. Proven in `Workspace.test.tsx`.

- **Leave guard** (FB-043 comment). `LeaveGuard` and `useLeaveGuard(dirty)`:
  while there are unsaved changes, the browser's leave prompt
  (beforeunload), and Noodle links inside it ask with a ConfirmDialog before
  the router hook runs; `confirm(leave)` guards the app's own actions.
  Proven in `LeaveGuard.test.tsx`.

- **Notebook: a resizable side panel** (FB-040). The panel's edge is a
  focusable separator: drag it, or ← and → (Shift for bigger steps), Home,
  End, and Enter for the starting width. `panelSize` (`{ default, min, max }`
  in pixels) sets the limits; `autoSaveId` keeps the width per panel between
  visits, as PanelGroup does.

- **Notebook: a read-only reason** (FB-040). `readOnly={{ reason }}` shows
  "Read only." and the reason above the cells in a live status (announced
  when it appears) and adds it to the notebook's description.
  `readOnly={true}` works as before. Both proven in `NotebookPanel.test.tsx`.

- **Tree** rows carry `data-node-id`, so a wrapper can tell which row a drop
  landed on (Workspace's file drop).

- **Terminal** (FB-044, beta): draws a terminal screen in tokens and hands the
  person's keys, pastes and size to the app as bytes; the app owns the byte
  stream. `createTerminalScreen({ rows, cols, scrollback, onReply })` is a
  small xterm screen model (`write(bytes | string)`, `resize`): wrap, CR, LF,
  BS, TAB, cursor movement, erase, insert and delete, scroll region, the
  alternate screen, cursor visibility and shape, application cursor keys,
  bracketed paste and SGR, with 256 and true colours snapped to the 16
  (`snapTerminalColour`), so only token colours are painted, at 4.5:1 or more
  in every brand and theme. An app with its own screen implements
  `TerminalModel`. Selection by mouse and by keyboard (Ctrl+Shift+M), Copy,
  Paste (bracketed when asked), Find in the scrollback, `terminalKeyBytes`
  (Ctrl, Alt, function keys, application cursor mode), `onResize` from a
  ResizeObserver, and connecting, connected and ended states with Reconnect.
  The screen is not a live region: state changes are announced once and the
  last lines are read on request (Ctrl+Shift+L). No new dependencies; nothing
  set by innerHTML or style attributes.

- **A world basemap that ships with Noodle: `<Map style="outline">`.** Natural
  Earth 1:110m countries (version 5.1.2, public domain; `basemap/NOTICE.md`),
  drawn as a MapLibre style built from tokens: sea `surface-0`, land
  `surface-1`, coasts and boundaries `fg-subtle` (4.5:1 on both, every theme
  and brand, High contrast included). No tiles, glyphs or sprites: nothing is
  fetched from another host. The data is 168 KB (56 KB gzipped) and loads only
  with a map that uses it, in a chunk of its own. `'blank'` stays the default;
  opt in with `style="outline"` or `--map-style: "outline"` in your CSS. For
  your own MapLibre map: `basemapStyle(theme, brand)`, `basemapColors`,
  `resolveMapStyle` (what the Map does with `style`), `worldCountries()` (the
  countries, joined on ADM0_A3 `id`) and `BASEMAP_LAYERS`. Proven in
  `mapStyle.test.ts`. FB-027 (map styles).
- **`htmlLabels(map, { layer, text, color?, anchor? })`**: labels for a point
  layer drawn as HTML over the map, so a style needs no glyphs (FB-027 (e)).
  They follow pan and zoom, are positioned with CSSOM only (strict CSP), and
  are `aria-hidden` like the canvas.

- **Collection: server-driven** (FB-027). Give `source` (any `RecordSource`)
  instead of `records`: the search (after a 250 ms pause), filters, quick
  filters, sort and page go out as a `ListQuery`, and the page of rows and the
  total come back. Filters show the server's counts; nothing is filtered or
  counted in the page. The list is the only view, with Previous and Next
  (`pageSize`, default 50), a status line with Check again, and a Callout when
  the source fails. `CollectionQuickFilter` takes `filters` (field → values) as
  well as, or instead of, `match`, so a quick filter can go to the server.
  Without a source nothing changes. `useCollection` accepts no source (null).
- **Saved views** (FB-027): `SavedViews`, and `savedViews` on `Collection`
  and `SourceCollection`. Named sets of search, filters, quick filters,
  compartments, sort and columns, stored by the app through `onSave`,
  `onDelete` and `onDefault`: open one, "(edited)" and Save view, Save as new
  (a unique name, shared, opened by default), rename, share, delete with Undo;
  someone else's view (`owner`) opens but can't be changed. The list opens
  with the default view; `active`/`onActiveChange` control it. A Columns menu
  comes with it. Also `viewMatches`, `defaultView` and the types `SavedView`,
  `SavedViewsConfig`, `SavedViewsProps`, `ViewState`.
- **Marked CSV export** (FB-027). Collection's and SourceCollection's Export
  CSV write the highest marking of what they export (each record's marking
  field, else the server's `_marking`, and the list's own `marking`) as the
  file's first and last line and in its name:
  `datasets-OFFICIAL-SENSITIVE-120.csv`. Still through `exportCsv` (formulas
  defused) and `useDownload`. A server-driven list exports every match, read
  500 at a time up to `EXPORT_LIMIT` (10,000), and says when it stopped.
  SourceCollection's Export offers "Export this page" or "Export all N" past
  one page. Helpers: `markedCsvFile`, `recordMarkingOf`, `markingSlug`,
  `fetchAllRows`, type `MarkedCsvFile`.
- **Print foundation** (FB-027). Paper is light whatever the theme (tokens.css
  repeats the light values for every theme and brand in print); `@page`
  margins and the marking banner space come from new `print` tokens
  (`--print-*`, and `print` in tokens.json, part of its contract). base.css:
  `data-print="only"` (paper only), `"keep"` and `"links"` beside `"hide"` and
  `"flow"`; room for MarkingBanner at the top and bottom of every printed page;
  table rows, figures and charts never split; table headers repeat; external
  links in running text print their address. Chart prints as an image drawn in
  the light theme (`chartToImage` takes `theme`). `usePrint` and `PrintButton`
  open closed `<details>` for printing. Collection and SourceCollection print a
  line saying what the list is narrowed to instead of their toolbar.
  Foundations › Print.

### Changed

- **`downloadText` goes through a DownloadProvider** (FB-062). When a
  provider is mounted, the file goes to its hook (the most recently mounted)
  instead of saving at once, so a call from outside React can't skip the
  host's audit. It now returns `Promise<{ error? }>`; a refusal is logged.
  Marked deprecated: inside a component use `useDownload().save`, which shows
  a refusal. Proven in `download.test.tsx`.

- SourceCollection's export file name now carries the count (and the marking
  when there is one), as Collection's does: `tables-12.csv`, not `tables.csv`.
  The marking line is also written at the end of the file.
- Chart wraps its canvas in a div (to hold the print image); `className` goes
  on the wrapper.

### Fixed

- **Noodle's own sites no longer fetch a basemap from another host.** The
  workspace, docs and demo set `--map-style` to OpenFreeMap; they now use the
  bundled `"outline"` basemap, and cluster counts and place names are HTML
  labels instead of glyph-based text. `npm run check` now fails on any URL to
  another host that the source would fetch (`scripts/check-urls.ts`), and
  `npm run build` runs the same check over the built bundle; links people
  click, XML namespaces and reserved names are allowed, and dependency
  message links are listed with reasons in `scripts/external-urls-allowlist.json`.
- **Map follows a brand change**, not only a theme change, when its basemap
  follows the theme.

## 0.12.0 (2026-12-07)

### Added

- **High contrast theme** (`data-brand="contrast"`), light and dark: all text
  at 7:1 (WCAG 2.2 AAA), lines and field borders at 3:1 or more on every
  surface, a black (light) or yellow (dark) focus ring. `initTheme()` picks it,
  live, when the system asks for more contrast (`prefers-contrast: more`) and
  the person hasn't chosen a brand; it outranks the app's default brand. Proven
  in `high-contrast.test.ts`. Foundations › Themes has a section on it.

- **CaptureForm: sending may take a while** (FB-048). `onSubmit` and
  `onSaveDraft` may return a Promise. While it is pending the form is
  `aria-busy`, both buttons are disabled, the one pressed shows its spinner
  (`aria-busy`), and a status line says "Sending…" or "Saving the draft…".
  The toast and the reset wait for it to resolve. Rejected, the answers stay
  and the error shows above the fields, focused (or on the fields: FB-049).
  Synchronous handlers work exactly as before.

- **CaptureForm: errors on the fields** (FB-049). `errors` (by field key)
  marks each field invalid with its message as its description and lists it
  in the summary, linked to the field; so does a rejected send or draft whose
  error carries `fieldErrors` (type `CaptureFormError`). Field ids now come
  from the keys: `idPrefix` + key, by default the definition's id and a
  hyphen ("water-sample-site"), so an app can link to a field.

- **FormBuilder: a field's type can be locked** (FB-053). `typeLocked` on a
  CaptureField (set by the app when entries exist) disables the type picker,
  with "Entries exist, so the type can't change." under it and a lock in the
  outline; label, key, help, required and options stay editable. It stays
  with the field through a new key, a move, Undo, export and import, and
  `updateField` keeps a locked field's kind.

- **Record history, a past version and posting a comment** (FB-055).
  `RecordSource` has optional `history(id)` (`Revision[]`: rev, at, by,
  note, newest first), `revision(id, rev)` (the record as it was) and
  `comment(id, text)`, and `patch` takes a `note` (`PatchOptions`) saved
  with the new version. `httpSource` maps them to `GET …/{id}/history`,
  `GET …/{id}/history/{rev}`, `POST …/{id}/comments { text }` and `_note` in
  the PATCH body; `mockSource` keeps a revision per write (`me`, `now`
  options) and the comments posted. `useRecord`'s `patch` passes the
  editor's note on. RecordPage takes `source`: its Comments tab reads and
  posts through it (CommentThread's `onPost` may now return a promise, and
  without one the thread is read-only), and its History tab lists the
  versions; choosing an older one shows the record read-only with "Back to
  the latest version".

- **A hook when an action or move finishes** (FB-058). `useRecord(source,
  id, { onActionDone, onTransition })` and RecordPage's `onActionDone` and
  `onTransition` are called with `(result, { kind, id, action })` once the
  call has resolved and the record has been read again (the copy the call
  answered with, or a fresh `get` when it answered nothing); never for a
  refusal. `schemaFromDescriptor` and `actionsFromDescriptor` take `state`
  (the page's useRecord state) so moves and actions run through it.
  `RecordAction.run`, `RecordAsk.submit` and `Transition.run` may return a
  promise (`AsyncChangeResult`); toasts and dialogs wait for it.

- **Content style** (FB-046). `.noodle-content` in `base.css` gives plain
  HTML Noodle's dense look with tokens only: h1–h6, p, small, a, lists,
  tables (figures right-aligned with `data-numeric` on a `td` or `th`),
  code, pre, blockquote, hr, form controls and details. Opt-in by class,
  in `@layer components` with `:where()` selectors, so utilities and your
  classes still win. `content-govuk.css` (opt-in, imported after
  `base.css`) maps GOV.UK class names inside `.noodle-content`: headings,
  body, lists, tables, summary lists, form groups and fields, buttons, tags,
  details, the grid and `govuk-!-margin-*` / `padding-*`. Both are plain
  CSS with nothing fetched, for sandboxed `srcdoc` frames under a strict
  CSP. Docs: Foundations › Content style.

- **`NotebookCellType.addable` and `runnable`** (FB-047). `addable: false`
  renders the type when a file holds it but leaves it off the add buttons,
  More, Cell type, its shortcut key and the shortcuts list.
  `runnable: false`: Run, Run all, Run above and below, Shift+Enter and
  Restart and run all skip the cell (`onRun` never gets it); it has no Run
  cell button, execution count, run state or "Ran in" line, and its prompt
  reads "Doesn't run".

- **`NotificationList` `onDismiss(ids)`** (FB-059). A Dismiss button on each
  row, named `Dismiss: <title>`, and "Dismiss all read" in the header. When
  a dismissed row leaves `items`, focus moves to the next row, else the
  previous, else the list's heading (WCAG 2.4.3), and the dismissal is
  announced.

- **One host hook for every download** (FB-060). `DownloadProvider`
  `onDownload(name, blob)` gets every file a Noodle component saves:
  OutputView's Download output, Notebook's Download .ipynb, Collection and
  SourceCollection Export CSV, QueryConsole, LogViewer, LineageGraph,
  Whiteboard (JSON and Mermaid), FormBuilder, and FilePreview and file-field
  links. With it set, Noodle never saves a file itself; if the promise
  rejects, the error is shown and nothing is saved. Without it, files save as
  before. Components use `useDownload()` (or `DownloadLink` for a file the
  host serves); `saveBlob` is the browser save, for a hook to call once its
  own step passes. Also exports `useDownloadHandler`, `DownloadHandler`,
  `DownloadResult`. The ds lint rule `no-direct-download` fails any
  design-system file that saves a file another way. Docs: Components →
  Downloads.

- **Collection `onOpen(record)`** (FB-050): opens a record your way. Titles
  and board cards stay real `<a href>` links (middle-click and new tab work);
  without `onOpen` a plain click, row click or Enter goes to NavigateProvider's
  router, else the browser.

- **Collection Export these N / Export all** (FB-051): when search or filters
  narrow the list, Export CSV offers both.

- **`recordCount(schema, n)`** (FB-052): "1 issue", "2,340 issues", by
  Intl.PluralRules.

- **SourceCollection `cells`, `rowActions`, `descriptor`, `verify`**
  (FB-056): a field's cell drawn your way; per-row commands (one or two
  buttons named "Close: <title>", more in a "Actions: <title>" menu) that run
  the source's transition or action, with confirm, a recorded reason, busy
  state, a re-read after and the server's words when refused; and the kind's
  transitions and actions marked `list: true` (new on `TransitionDescriptor`
  and `ActionDescriptor`) offered on rows the record's `_can` and status
  allow. Exports `SourceRowAction` and `listActionsFromDescriptor`.

### Changed

- NotificationList: the unread dot is the mark read/unread button; the
  separate envelope button is gone. Filled dot: "Mark as read"; hollow ring:
  "Mark as unread"; a 24px hit area. Without `onMarkRead` the dot is
  decoration, as before.

### Breaking

- **The GDS brand** (`data-brand="gds"`). `BrandId` no longer includes `'gds'`;
  a saved `gds` choice falls back to the app default. Its GOV.UK chart set and
  the theme builder's GOV.UK font preset are gone too.

### Fixed

- `Logo` never wraps its wordmark. The docs site header no longer lets the
  version tag overlap "Noodle Design system" at medium widths; the area name
  shows from the xl breakpoint.

- **Select under a strict CSP** (FB-054). Opening a Select (a One choice
  question in CaptureForm, the builder's type picker, anywhere) added Base
  UI's `<style>` for hiding the scrollbar to `<head>` with no nonce, which
  `style-src 'self' 'nonce-…'` blocks and logs. Select no longer renders it
  (the rule only applies to a popup aligned over its trigger, which Noodle
  never uses). Save draft, the toast and the busy state write styles only
  through the CSSOM. A test fills a form in through Save draft and Submit
  watching every way a policy blocks a style; checked in Chrome under the
  policy too: one violation before, none after.

- **httpSource: a 403 on a write is no longer "Page not found"** (FB-057).
  A 403 on a read is still `not_found`, so a hidden record reads exactly like
  a missing one. On a write (patch, create, transition, action, comment) it
  is the new `forbidden` kind, carrying the server's RFC 9457 problem
  (`SourceError.problem`); its `detail`, else `title`, is the message, which
  RecordPage shows in the "not done" toast. A problem `type` ending
  `/step-up`, or `stepUp: true`, sets `SourceError.stepUp`
  (`isStepUpProblem`); the refusal comes back as `{ error, stepUp: true }`
  and RecordPage with `stepUp={{ onContinue }}` offers StepUpPrompt, then
  runs the action again. Also exported: `errorKindFor`, `changeError`.
  Descriptor actions without `onError` now answer their refusal instead of
  losing it.

- **Collection opened records with `location.hash`** (FB-050), which broke
  history routing. It now uses `onOpen`, the router hook or the link itself.

- **Collection Export CSV skipped formula defusing and the filters' order**
  (FB-051). It now goes through `exportCsv` (cells starting `=`, `+`, `-`,
  `@` are defused, CRLF line ends) and writes the rows shown in the list's
  sort order.

- **Collection's count read "1 assessments"** (FB-052). It reads "1
  assessment", and "2 of 3 assessments" when filtered.

- **Table row clicks** no longer also fire when the click was on a link,
  button or box inside the row (a title link opening in a new tab opened the
  row too), or in a menu the row opened.

## 0.11.0 (2026-12-07)

Fit for an air-gapped app under a strict CSP: what Analysis Stack found
breaking in 0.9 and 0.10 (plans/customer-analysis-stack.md).

### Breaking

- **Dates are written "8 November 2026", in UTC.** `formatDate`,
  `formatDateTime` ("8 November 2026, 09:30 UTC"), `formatDay` and
  `relativeTime` beyond two weeks were "8 Nov 2026" in the browser's time
  zone. Timeline's default time, Notebook's "Ran at" (now "… UTC"),
  ScheduleInput's next runs ("Mon 7 December 2026, 06:30 UTC") and
  NotificationList's Today/Yesterday follow. Tests that match the old text
  need the new.
- **The theme kit is an opt-in entry.** `checkContrast`, `checkChartSet`,
  `brandColor`, `semanticValues`, `draftFrom`, `draftValues`, `brandCss`,
  `brandSource`, `brandJson`, `parseBrandJson`, `PALETTE_GROUPS`,
  `PALETTE_KEYS`, `CHART_BAND` and their types are no longer exported from
  the index: import them from `themeKit`. They need `culori`, a build-time
  package, which the index now never reaches (proved by
  `runtime-deps.test.ts`).
- **`--map-style` is `"blank"`.** A release no longer points the Map at
  OpenFreeMap (another host). Serve a style and pass `style`, or set the
  token in your CSS; see VENDORING.
- **`initTheme()` with no theme default follows the system** light or dark
  setting, live, until the person chooses. It was always dark. Pass
  `initTheme({ theme: 'dark' })` to keep that.
- **`ds-lint` fails a colour class that isn't a token**
  (`no-unknown-colour-token`: `border-border`, `text-muted`, `bg-accent`…,
  which Tailwind silently drops) and `color-mix(in …)` in app code
  (`no-inline-color-mix`). Over Analysis Stack's 118 files it finds one:
  `src/report/ReportView.tsx:615`.

### Added

- **Page primitives** (customer brief item 4, beta). `Page`: the PageHeader
  (crumbs, the one h1, `subtitle`, meta, actions) over a content column;
  `scroll` for a fixed-height host. `Panel fit`: a panel as tall as its
  content, bordered, with the same header strip, for blocks down a page.
  `ResourceState` with `Resource<T>`: a named spinner while loading, then the
  fixed not-found, refused, error (with request id) and unavailable states,
  then the children; a 403 reads as not found unless `forbidden="refused"`;
  "Try again" / "Check again" buttons, never a refresh. `problemKind(status)`.
- **Security-aware states** (item 8, beta). `ErrorPage` for 404, 403 (the
  same markup as 404 by default: "Page not found", no code on screen), 500
  (with the request id) and 503 (Check again). `MaintenanceBanner` (planned or
  under way) for AppShell's `banner`. `AccessEnded`: an opaque takeover that
  can't be dismissed when the session expired, access was removed or the
  person signed out elsewhere. `StepUpPrompt`: "Confirm it's you" before a
  sensitive action; the app does the check and a failure shows fixed words,
  never the server's message. Fixed words are exported (`PROBLEM_WORDS`,
  `PANEL_PROBLEM_WORDS`, `ACCESS_ENDED_WORDS`, `STEP_UP_WORDS`); apps pass
  their own ruled words in `words`. Typed confirmations stay `TypedConfirm`.
- **Status vocabulary** (item 5). 46 new words, 60 in all, in ten groups
  (`STATUS_GROUPS`): runs (requested, scheduled, starting, sealing, paused,
  succeeded-with-warnings, timed-out, out-of-memory, revoked, seal-failed),
  versions (unpublished, binned), checks, approval (templates and requests),
  health, landing files, backups and restore, and access. `statusWord` and
  `statusMeta` read any case, snake_case and the `STATUS_ALIASES` ("success",
  "pass", "review"), so stored values go straight into `StatusTag`. The first
  fourteen words keep their order, spelling and look. `StatusMeta.group` is
  now `StatusGroup`, a wider union.
- **Router hook** (item 9). `Link`, `NavList` and `PageHeader` (crumbs) take
  `navigate(href)`, or read it from `NavigateProvider`: a plain left click
  routes, while modified and middle clicks, other targets, downloads and
  external links still go to the browser, and the href stays real. Also
  exported: `useNavigateFn`, `routeClick`, `isRoutableClick`, `NavigateFn`.
- **Marking schemes.** `setMarkingScheme([{ name, intent }, …])` (lowest
  first) makes banners, tags, `markingRank` and `highestMarking` use the
  app's levels; `UK_MARKING_SCHEME` is the default, `markingScheme()` the one
  in use. `markingIntent` and `markingRank` take an optional scheme. Markings
  in the `CLASS // COMP / COMP // CAVEATS` form are read by their first part.
- **Capture forms** (beta): forms for data entry, defined as data. A
  `FormDefinition` is JSON (`noodle.form/1`): sections of fields using the
  record system's own kinds (`CAPTURE_KINDS`: short and long text, number,
  date, one and several choices, tags, identifier, length of time) with
  required, help, options, limits, whole numbers, lengths, a pattern with its
  own message, earliest and latest days, and a show-if rule on an earlier
  answer (`ShowIf`). Nothing in a definition runs as code.
  - `CaptureForm` fills one in: fieldsets per section, rules show and hide
    fields, Submit checks only what is shown and lists the problems in an
    `ErrorSummary` linked to each field, then sends the cleaned answers
    (undo, nothing or `{ error }`, as elsewhere). `preview` checks without
    sending.
  - `FormBuilder` edits one: an outline (select, move by button or Alt+↑/↓
    across sections with the new place announced, remove with Undo; moves
    that can't happen are absent), settings for the form, a section or a
    field, a live preview, the definition's problems as links to each fix,
    and Import and Export as JSON. It never saves: pass Save and Publish as
    `actions`.
  - Helpers: `validateDefinition`, `validateSubmission`, `visibleFields`,
    `conditionHolds`, `cleanSubmission`, `parseDefinition`,
    `exportDefinition`, `emptyDefinition`, `moveField`, `captureFieldDef`,
    and `compileDefinition`, which makes a `RecordSchema<CaptureRecord>` so
    submissions list, filter, sort and export in a `Collection`.
  - Docs: Components › Capture form and Form builder; Patterns › Data
    capture. Demo: Soup › Forms (`#/demo/soup/forms`).
- **Capture forms: sections that show for some answers.** A
  `CaptureSection` takes `showIf`, like a field, naming a field in an
  earlier section; while hidden, its fields are neither checked nor sent.
  `visibleSections(definition, values)` lists the sections shown. The form
  builder edits the rule in Section settings and marks such sections in the
  outline; renaming the source field carries into the rule, removing it
  releases the section. `validateDefinition` refuses a rule on a later or
  missing field.
- **Capture forms: file upload fields** (`kind: 'files'`, "File upload"),
  with `accept`, `maxFiles` (1 offers one file only) and `maxBytes`,
  checked on Submit in plain words. Files come to `onSubmit` as FileRefs
  carrying the browser File for the app to upload; nothing is sent from the
  form. `acceptsFile(accept, file)` is the match it uses. FieldDef takes
  `accept` and `maxFiles`, which the record `files` editor now passes to
  FileInput.
- **ds-lint `focus-ring-needs-style`**: fails `outline-none` followed by a
  focus width (`focus-visible:outline-2`) with no style, which in Tailwind v4
  draws no ring at all. Add `focus-visible:outline-solid` (or bare
  `focus-visible:outline`). Apps running the release's ds-lint may see new
  errors; each is a focus ring that was not showing.

### Fixed

- **Storage never throws.** Theme, density, brand and saved panel layouts
  work in a sandboxed iframe without `allow-same-origin` (choices last for
  the visit) and in private mode.
- **`ds-lint-ignore-next-line` is documented** beside `ds-lint-ignore`.
- **Release guard:** a module marked `@opt-in` in its header (themeKit,
  ontology/core) is not taken for a half-done change.
- PageHeader's crumbs put the chevron between crumbs, not after the last.
- Canvas showed no focus ring when tabbed to (WCAG 2.4.7): its
  `outline-none` left the ring's style at none. Found by `audit:contrast`.
- `audit:contrast` reads focus rings drawn by `::before` and `::after`, so a
  row-covering link (NotificationList) is no longer reported as having none.

### Changed

- VENDORING says what an app needs to decide: OFL-1.1 for the bundled
  fonts, its own basemap, its marking scheme.

## 0.10.0 (2026-12-07)

### Added

- **`List`**, the general list. `[label, value]` pairs make the key/value
  list `PropertyList` drew (same markup, same look); anything else makes a
  bulleted list, a numbered one with `ordered`, or one without markers with
  `bare` (it keeps its list role). Exports `ListProps` and `ListPair`.
  Docs page renamed from Property list to List (`#/design/components/list`).
- **Data layer** (FB-028, beta). `RecordSource` is how a page gets records
  from a server: list (search, filters, compartments, sort, paging, facets),
  get, patch with If-Match, create, transition, action, activity, comments,
  relations and a live `subscribe`. Server fields `_version`, `_marking`,
  `_can` and `_locks` drive the page. Hidden and forbidden both come back as
  `not_found`. `useCollection` (optimistic patch with undo, `waiting` count,
  `stale`, Check again) and `useRecord` (not found, 409 conflict and resolve,
  transitions, actions). Adapters: `mockSource` (offline, with
  `serverPatch`/`serverAdd`/`setLive` to act as other people) and
  `httpSource` (same origin only, SSE), picked by `sourceFor`.
  `schemaFromDescriptor` and `actionsFromDescriptor` build a RecordSchema
  from the server's descriptor; verify hooks that a page lacks refuse.
- **Ontology as data** (FB-037, beta). `noodle.ontology/1` documents in
  `src/ds/ontology`: `createOntology` (namespaces, `extends`, relations,
  lineage), `validateOntology`, `schemaFromKind`, `entityId` and
  `parseEntityId`. The core document is opt-in from `ds/ontology/core`.
- **Record kinds**: `references` (many links, chips with Remove and Add…) and
  `secret` (write-only; shows "Set, replaced …", edits with SecretInput).
  `FieldOption.category` (`STATUS_CATEGORIES`) and `Transition.allowed(record)`.
  `formatUtc` writes "8 November 2026, 09:00 UTC".
  `useActionRunner` is exported, to run record actions (confirm, reason,
  verify, ask, toast) from a menu outside RecordPage.
- **SchemaBrowser**: a group with `access: 'denied'` shows locked with "No
  access", doesn't expand, and its children are never searched or counted.
- **SourceCollection** and **CompartmentFilter** (FB-029, beta): the
  server-driven list, with search, facet filters with server counts, sort,
  paging, j/k and `/`, marked CSV export and LiveStatus; the compartment
  filter is always present and offers only what the person may open.
- **DataPreview**, **ColumnProfiles** (`profileColumn`), **SnapshotList**,
  **SnapshotNotice** and `schemaDiffText` (FB-030, beta): the first rows at a
  snapshot under its marking, with typed headers, "null" for null, withheld
  columns; column profiles; snapshots with "as at" and compare.
- **Freshness** (`freshnessState`), **LiveStatus**, **DataAsAt**, **ReadSet**
  (`readSetMarking`) and **StaleNotice** (FB-029, FB-031, FB-036, beta):
  fresh, late and stale against a target; live state with Check again and
  never a refresh by itself; the "Data as at" line; what a run read; newer
  data than a sealed version.
- **LineageGraph** (`layoutLineage`, `lineageAround`, `cleanEdges`,
  `exportLineageSvg`, `LINEAGE_KINDS`) and **OutcomeStrip** (`OUTCOMES`,
  `outcomeText`, `outcomeSummary`) (FB-031, beta): table and pipeline
  lineage with its own layered layout (no graph library), and test results
  as a strip with words, not colour alone.
- **QueryConsole** (`markedCsv`, `catalogueCompletions`) and **LogViewer**
  (`parseLog`) (FB-032, FB-034, beta): the SQL console with completion, Run
  selection, Cancel, a marked result grid, History, Saved, a quick chart and
  Explain; "no access" reads as "not found". A virtualised log with follow,
  levels, search, First error and a marked download.
- **SecretInput** (`SECRET_CHECKS`), **CredentialCard** (`expiryState`),
  **ConnectorCard**, **ConnectorGrid** (`CONNECTOR_TYPES`),
  **ConnectionTest**, **TypedConfirm** and **ApprovalState** (FB-035, beta):
  write-only secrets, credential facts and expiry, connector types, a
  cancellable test with the secret redacted, type-the-name confirmation and
  a second person's approval.
- **Getting data in** (FB-033, FB-036, beta): `parseCsv` and `detectSchema`
  (RFC 4180, bad rows reported by line; types, mixed types, UK dates),
  **UploadQueue** (parts, speed, resume, checksum), **SchemaReview**
  (`compareSchema`, `normaliseType`, `COLUMN_TYPES`; append turned off with
  the reason) and **DataPicker** (`insertQueryText`, `QUERY_LANGUAGES`:
  insert or drag SQL, Python or R).

### Deprecated

- **`PropertyList`**: write `List`. It still works, renders exactly what
  `List` does with the same pairs, and will go in 1.0. Nothing to change to
  take this release.

## 0.9.0 (2026-12-06)

The record system: Noodle becomes a design system, not a component library.
Apps describe each kind of thing once; templates place, edit, filter and sort
every field the same way. New Patterns › Records page.

### Added

- **Print**: `data-print="hide"` drops an element on paper and
  `data-print="flow"` lets a scrolling container run across pages
  (base.css). AppShell hides its app bar and sidebar and flows its main area;
  RecordPage hides its actions and tabs, so printing a record (Know's "Print or
  save as PDF") gives the document, not the app.
- **`MarkdownEditor`** (beta) and **`MARKDOWN_COMMANDS`**, types
  `MarkdownCommand`, `MarkdownTrigger`, `MarkdownTriggerItem`,
  `MarkdownEditorProps`: a Markdown page editor on CodeEditor. A formatting
  toolbar (one tab stop, arrow keys), an Insert menu of every command by
  group, slash commands (/ at the start of a line or after a space), app
  trigger lists (@ mentions), Ctrl/⌘+B, I and K, a hint line, and an optional
  live preview (side by side at md+, Write/Preview below). Default commands:
  headings, lists, task list, table, code block, quote, divider, expand, table
  of contents and five panels (the Markdown macro fences).
- **`RecordPage` `markdown`** (type `RecordMarkdown`): macros, link schemes and
  parts for every Markdown body and preview, slash commands and triggers for
  the editor, and `wrap` around each rendered body (Know wraps it in
  `Annotations`). Markdown fields are now written in `MarkdownEditor`.
  **`RecordPage` `tab` / `onTabChange`**: the open tab, controlled.
- **CodeEditor**: `completeTriggers` (default `['.']`) with
  `CodeCompletionContext.trigger`; `CodeCompletion` `from`, `select`,
  `keywords` and `section`; `handleRef` (`CodeEditorHandle`: `focus`,
  `getSelection`, `setSelection`, `replaceSelection`, `insertBlock`);
  `aria-describedby`.
- **`Markdown` `macros`** and **`MARKDOWN_MACROS`**, type `MarkdownMacro`: a
  fenced block whose first info word names a registered macro renders the
  macro instead of a code block. Built-ins, opt-in: ```` ```callout
  info|note|success|warning|danger [title] ```` (a `Callout`), ```` ```expand
  Title ```` (details/summary) and ```` ```toc ```` (an `Outline`). Unknown
  names stay code; raw HTML stays escaped. `MarkdownBlock` code blocks gain an
  optional `info`. Built for Know's page macros and embeds.
- **`MarkdownDocument`** gains `components`, `macros`, `allowSchemes` and
  `resolveUrl`; a caller's `Heading` is wrapped so outline ids still land.
  `markdownOutline`, `Outline` and `OutlineHeading` now live in Markdown.tsx
  (re-exported from record/Document as before).
- **`Annotations`** (beta) and **`findTextRange`**: comments on passages of
  rendered text, highlighted with the CSS Custom Highlight API (the DOM is not
  changed), a Comment button on selection and Ctrl/⌘+Alt+M, click a highlight
  to select its thread. Highlights are invisible to screen readers, so apps
  list the threads too. New contrast pairs: `fg`, `fg-muted` and
  `primary-text` on `warning-soft`.
- **`TemplateGallery`** (beta): pick one template to start from. Cards in a
  single-select group (arrow keys, Home/End), category chips, search, an empty
  state and a labelled preview beside or below the cards by the gallery's own
  width; Enter or double-click calls `onConfirm`. Built for Know's new-page
  dialog.
- **`PermissionMatrix`** (beta) and **`normalizePermissions`**: who can do what,
  a checkbox per subject and permission. `implies` is followed both ways
  (granting Edit grants View; revoking View revokes Edit); included and locked
  cells say why; a row summary ("Can edit"); read-only mode with icons and
  text. Built for Know's space permissions.
- **`QueryBar`** (beta) with **`parseQuery`**, **`matchQuery`** and
  **`completeQuery`** (`src/ds/query.ts`, no React): a JQL-style query for
  filtering records, e.g. `project = ING AND status != Done AND labels =
  freshness ORDER BY priority`. The app declares its fields (`QueryField`:
  option, text, number, date, labels, person); the language has AND/OR (AND
  binds tighter), NOT, brackets, `= != ~ !~ > >= < <=`, `IN (…)`, `NOT IN`,
  `IS [NOT] EMPTY`, quoted values, free-text words, `ORDER BY field ASC|DESC`,
  `currentUser()`, `now()`, `startOfDay()`, `startOfWeek()` and relative dates
  (`-7d`, `-2w`, `-12h`). Errors carry a span and say what to type ("Unknown
  field "stauts". Did you mean "status"?", ""Blocked" is not a status. Try: To
  do, In progress, Done"). The bar is a combobox with suggestions for fields,
  the operators that suit each field, values and keywords (↑/↓, Enter/Tab to
  accept, Esc to close), `aria-invalid` and `aria-describedby` errors in
  danger text, Enter runs a valid query through `onSubmit`, and an `actions`
  slot for Save filter.
- **`Gantt`** (beta): a roadmap of items as bars over calendar days (epics,
  a release plan, a migration schedule). Sticky label column, a timeline
  that scrolls sideways, `week` / `month` / `quarter` scales, a Today
  marker, one level of collapsible sub-items, progress as a filled strip
  and a percent, and dependency connectors said as "Blocked by …". With
  `onChange`, drag the body to move or an edge to resize, or focus a bar and
  use ←/→ (Shift+←/→ for the end), each change announced; unscheduled rows
  get a "Schedule" button. A `grid` with a row header per item and roving
  focus (↑/↓, Home/End); Enter or click opens (`onOpen`, or `href` as a link).
  Types `GanttRow`, `GanttDependency`, `GanttRange`, `GanttDates`, `GanttScale`. `GanttRow.editable: false`
  keeps one row's dates fixed while the rest move (a roadmap's child issues).
  Bar names and announcements write dates in full, in UTC ("1 December – 19 December 2026");
  only the axis ticks are short. No `<style>` or inline style strings, so it works under a strict CSP.
- `Collection` board swimlanes, quick filters and chosen columns. `lanesBy` (an option, person or reference field) draws one collapsible lane per value under a single row of column headers (counts and WIP limits across lanes); `lanes` names and orders them (listed lanes show when empty, the rest go in Other); `laneChoices` adds a Swimlanes menu to the board toolbar (controlled with `onLanesByChange`). Dragging a card into another lane's column calls `onChange` once with both fields; the card ⋯ menu gains "Set <lane field>". `quickFilters` adds toggle buttons (aria-pressed, AND, every view; `activeQuickFilters` / `onQuickFiltersChange` to control). `columns` picks and orders board columns from the groupBy field and counts the rest ("3 issues in hidden columns"). New types `CollectionLane`, `CollectionQuickFilter`, `CollectionColumn`. All optional; existing boards are unchanged. Tests: `collection-lanes.test.tsx`.
- **`CheckMatrix`** (Inputs): a rows × columns grid of checkboxes for workflow transitions (from × to) or role permissions (role × action). Semantic table with caption, row/column/colgroup headers, sticky first column and sideways scroll on narrow widths; each checkbox named "From Triage to Resolved" (`cellLabel` to override); disabled cells with a reason (tooltip + aria-describedby); `readOnly`; optional select-all per row and column (`bulk`, mixed state, skips disabled cells); one tab stop with arrow / Home / End / Ctrl+Home / Ctrl+End navigation. `matrixKey(row, col)` builds the "rowId:colId" keys.
- **`TimeTracking`** (Data display): estimate, logged and remaining as figures and one bar (`role="img"` with a summary sentence); overrun said in words with a warning icon ("2h over estimate"); work log newest first with relative times and optional Remove; optional log form (time spent typed as "1h 30m" via `parseDuration`, optional new remaining estimate and note, field-level errors, `{ error }` from `onLog` shown as an alert). `timeTrackingSummary()` exposes the figures.
- **`NotificationList`** (Data display): inbox grouped by Today / Yesterday / Earlier (or by `group`), unread as a dot, bold title and "Unread:" for screen readers; whole row opens (link with `href`, else button) while the per-row "Mark as read/unread" button doesn't; header with live unread count (`role="status"`), All / Unread filter with counts (controlled or not) and Mark all as read. `groupNotifications()` exposes the grouping.
- **Notebook for apps with many languages** (FB-039, FB-040, FB-042, beta).
  `NotebookCellType` takes `signature` and a command-mode `shortcut`; `newCell`
  sets what new cells start with (the default language); **Tags and properties**
  in a cell's menu edits `metadata.tags` (`NOTEBOOK_TAGS`, `cellTagsOf`) and
  your `cellProperties`; tags show on the cell. Slots: `marking` (by the title),
  `banner` (above the cells), `status` (status bar); `NotebookPanel.count`, and
  side panels open as a drawer on narrow screens. Kernel input:
  `inputRequest` (`NotebookInputRequest`) and `onInput`, a field under the cell
  that takes focus, masked for passwords. Paste in command mode reads Jupyter
  JSON and `# %%` scripts as cells (**`cellsFromText`**, or your
  `onPasteCells`), and Z undoes a paste. Cells take `clearPending` and
  `outputsWithheld` (shown with OutputsWithheld); `maxLines` and `maxOutputs`
  fold long output.
- **RunProgress** (beta): a run of many steps as it goes: StatusTag, "Cell 4
  of 12" with a bar, the error with a button to the step, an action when it
  ends; `compact` for a status bar.
- **ParameterForm** (beta): typed parameters (string, integer, number,
  boolean, date, choice and several choices) with checks in plain words, as a
  panel or a row; `validateParameters`, `parameterValue`.
- **Notebook outputs under a strict CSP** (FB-041, beta). `OutputView` now
  draws ANSI colours (16 colours and bold, as text tokens that meet AA in both
  themes and every brand) in streams, tracebacks and text/plain, with `\r`,
  `\b` and erase-line folded as a terminal does; image/gif and image/webp, sized
  from Jupyter's `metadata[mime].width/height`; **`CHART_MIME`**
  (`{ spec, rows }` or a ChartOption, drawn by Chart with Show as table) and
  Plotly figures (`PLOTLY_MIME`, converted by **`plotlyToChart`**, no
  dependency); output longer than `maxLines` (default `MAX_OUTPUT_LINES`, 200)
  as its first and last lines with "Show all 100,000 lines" and "Download
  output". A renderer gets the whole MIME `bundle` and may return `undefined`
  to pass to the next type. `NotebookOutput` data outputs take `displayId`.
  New: **`SafeHtml`** and **`sanitiseHtml`** (untrusted HTML, allow-listed,
  drawn as React in the page); **`appendOutput`**, **`clearOutputs`** (with
  `wait`, via `clearPending` on the cell), **`applyUpdate`** (display updates
  across cells) and **`limitOutputs`**; **`AnsiText`**, `ansiLines`,
  `foldConsole`, `joinStream`, `stripAnsi`; **`OutputsWithheld`** (FB-036).

- **`Notebook`: your own cell types, panels and marks** (beta). `cellTypes`
  adds kinds of code cell beside Code and Markdown (SQL, chart, input): an
  editor language and completions of their own, a `header` strip above the
  editor, or `render` to draw the input yourself, with `NotebookCellApi`
  (`update(patch, { run })`, `run()`). Cells keep the type in `language`
  (written to .ipynb as VS Code's `metadata.vscode.languageId`) and keep
  their `metadata` (Jupyter's tags). `stale` marks a cell's outputs out of
  date ("Out of date" tag, dashed output edge, in its name). `panels` adds
  side panels beside Outline and Variables (controlled with `panel` and
  `onPanelChange`); `cellBadges` and `cellActions` add marks under the prompt
  and buttons in the cell toolbar; `onActiveChange` reports the selected
  cell. Output renderers now get the `cellId`.
- **`SchemaBrowser`** (beta): a data catalogue for a side panel. Sources ›
  schemas › tables › columns on Tree, with search over table and column names
  (matches kept with their ancestors, a live match count), row counts,
  "Updated 4m ago" and stale said in words, and the selected table's Columns,
  Preview (your `preview` rows, in a sideways-scrolling Table) and Profile
  tabs, Copy name, and Enter to activate. `profileColumns(rows)` gives nulls,
  distinct, min, max and mean per column.
- **`ChartBuilder`** (beta): a form for a chart spec (type, X, measures,
  series, aggregate, sort, top N, stacked, horizontal, bins, title) with a
  live `<Chart>` preview, or the reason it can't be drawn. **`chartOption`**,
  **`suggestChart`**, **`inferFields`**, **`describeChart`** and the
  `ChartSpec` types turn rows and a spec into a themed ECharts option. They
  are pure, so a notebook kernel's worker can use them.
- **`ScheduleInput`** (beta): pick how often a job runs (manual only,
  hourly, daily, weekdays, weekly, monthly or a custom cron) and get a
  five-part cron, or null for manual. An incoming cron opens as its preset,
  otherwise as Custom, which is checked as you type (the error in words,
  `aria-invalid`). Shows the schedule in words and the next five runs.
- **`RunHistory`**, `RunEntry` (beta): the runs of a job as a table: status in
  words and an icon, started, duration (live while running), trigger, who
  and the result, with the error under a failed run. Above it: the last run,
  the success rate and the median duration. Rows select; Retry on failed and
  cancelled runs, Cancel on queued and running ones. Stacks when narrow.
- **`nextRuns(cron, from, count?, { timeZone? })`**: the next times a cron
  fires, in UTC or local time, with cron's day-of-month or weekday rule.
- **Whiteboard: writing in shapes and on lines.** Double-click (or Enter on)
  a shape or note to type in place: a real text field named for the item
  ("Text in Rectangle 3"), centred both ways by default, wrapping inside the
  shape's inner box (`whiteboardTextBox`) and clipped there. Text alignment
  buttons set `align` (left, centre, right) and `valign` (top, middle,
  bottom); Mermaid export keeps them in a `wb-align-…` class. Double-click a
  line to label it where you clicked: the label sits on the line on the
  surface colour at `labelAt` (0–1, kept as the ends move), drags along it
  or a little off it (`labelOffset`), and has a side handle for the width it
  wraps at (`labelWidth`). Escape now saves an edit rather than cancelling.
- **Whiteboard: context menu.** Right-click, Shift+F10 or the menu key: Cut,
  Copy, Paste, Paste here, Duplicate, Delete, Edit text, Bring to front,
  Bring forward, Send backward, Send to back, Copy as Mermaid (with the kit)
  and Colour; on the empty board Paste here, Select all, Zoom to fit, Insert
  Mermaid. Only what applies is shown. New keys `]`, `[`, Ctrl/⌘+`]`,
  Ctrl/⌘+`[` and Shift+1. `WhiteboardMermaidKit` gains `boardToMermaid`.
- **`ContextMenu`**: a Menu opened at a point (right-click, Shift+F10)
  instead of from a trigger.
- **`CanvasHandle`** gains `toWorld`, `copy`, `cut`, `paste(at?)`,
  `canPaste`, `duplicate` and `selectAll`. Ctrl/⌘+D now duplicates without
  overwriting the clipboard. Fixed: double-clicking a node with a mouse now
  calls `onActivate` (the drag's pointer capture had aimed the double-click
  at the surface); a mouse press no longer joins a stale pointer into a
  pinch.
- **Whiteboard: pen ink.** Pen strokes are drawn as smoothed ink that thins
  as the pen speeds up, while you draw and after, instead of a fixed-width
  polyline. Uses perfect-freehand 1.2.3 (MIT), vendored unchanged in
  `third-party/perfect-freehand/` with its licence: no new package to
  install. Saved boards are unchanged (the pointer's path is stored).
- **Whiteboard: Figma-style tools.** Icon-only tools in Figma's order (Move V,
  Frame F, a shapes button with a flyout, Pen P, Text T, Sticky note S (N
  still works), Connector C, Hand H), each with its name and key in a
  tooltip. The shapes button (Rectangle R, Line L, Arrow Shift+L, Ellipse O,
  Diamond D) remembers the last shape. A tool goes back to Move after one use;
  hold Shift as you finish to keep it. Left and Right move along the toolbar.
- **Whiteboard: lines and arrows**, drawn exactly from where the pointer went
  down to where it came up at any zoom and pan. An end that lands on a shape's
  connection point fixes to it and follows the shape. Lines, arrows and
  connectors paint over shapes and notes. Drag a selected line's ends to move
  them; Shift draws at 45°.
- **Whiteboard: the real shape while drawing**: an ellipse while you drag the
  ellipse tool, where it will land. Shift makes a square or circle, Alt draws
  from the centre, a click drops a default-size shape, and Escape cancels.
  Drawn shapes are no longer snapped to the grid, so the preview and the
  result match.
- **Canvas: resize from a selection box.** Eight handles, and the whole edge
  is a drag target. Shift keeps the proportions, Alt resizes from the centre,
  dragging past the far side flips, and `minSize` (default 16) holds. Several
  selected nodes scale as a group, and connectors follow live. Shift+Alt+Arrow
  resizes by five grid steps. New props `edgesAbove`, `onHandle` and
  `minSize`; `CanvasNode.passThrough`; `CanvasNodeState.rectOf`; `onDraw`
  gains `altKey` and a `'cancel'` phase. Helpers `resizeBox`, `scaleRect`,
  `RESIZE_HANDLES`.
- **Mermaid on the Whiteboard** (beta, opt-in: see below): **Insert Mermaid** pastes a flowchart
  (or `graph`), `sequenceDiagram` or `erDiagram` as native, editable shapes,
  connectors and frames, with a live preview and a list of what was
  simplified; **Export Mermaid** writes the board, or the selection, as a
  `flowchart` to copy or download (`.mmd`). Type and colour round-trip as
  `wb-*` classes; lines fixed to shapes at both ends become links; positions,
  pen drawings and line styles don't. Helpers
  `mermaidToBoard`, `boardToMermaid`, `MERMAID_CLASSES`.
- **`MermaidDiagram`** (beta): Mermaid text drawn as SVG in the current theme
  and brand (token values resolved at runtime with `mermaidThemeVariables`,
  redrawn on theme change), with its source as the text alternative. Also
  `renderMermaidSvg`, `insertMermaidSvg`, `withCspSafeStyles`, `loadMermaid`,
  `mermaidLabelText`, and the Whiteboard's `MermaidImportDialog` and
  `MermaidExportDialog`.
- **Opt-in entry `mermaid/`** for all of the above, outside the main index:
  it needs the `mermaid` package (MIT), which only apps that import it
  install. `Whiteboard` gains `mermaid={() => import('…/mermaid')}` for its
  Insert and Export Mermaid buttons; without it there are none. `mermaid`
  loads on first use in its own chunks, and nothing is fetched at runtime.
  Works under a strict CSP (no `'unsafe-inline'` or `'unsafe-eval'`) with
  no violations logged: Mermaid itself writes style attributes, adds a
  `<style>` and parses markup (DOMPurify, innerHTML), so while it draws those
  go through the CSSOM, markup reaches the parser with inline styles set
  aside, and every `<style>` carries the `csp-nonce` meta tag's nonce.
  Checked in Chrome under the policy. See VENDORING.
- **`Canvas`** (beta): an infinite canvas of nodes and connectors. Pan (drag,
  Space+drag, scroll; Shift+drag draws a marquee), zoom (Ctrl/⌘+scroll, pinch, + and −, Fit, a zoom
  readout), a dot grid with snap, a minimap, click, Shift-click and marquee
  selection, move by drag or arrow keys, resize, delete, undo and redo, copy,
  cut, paste and duplicate, and orthogonal or curved connectors with
  arrowheads drawn by dragging from a port (or L with two selected).
  `validateConnect` refuses a connection with a reason, shown and announced.
  Nodes are a multi-select listbox (Tab, arrows, Enter, Space); an Outline
  lists every node and connection as text; ? opens the shortcuts.
- **`PipelineGraph`** (beta): a data workflow as assets (source, staging,
  mart, report, op) with group, owner, "Materialised 4m ago" and a status tag
  (Never run, Queued, Materialising, Succeeded, Failed, Stale), laid out left
  to right. Groups are labelled boxes that collapse; selecting an asset lights
  its upstream and downstream lineage and opens its definition, last runs and
  schema. Materialise selected and Materialise all, with runs flowing along
  the edges. With `onChange` it is an editor: add from a palette, connect,
  rename, delete, undo; a connection that would make a cycle is refused with
  the path it would close.
- **`Whiteboard`** (beta): sticky notes in token colours, rectangles,
  ellipses, diamonds, text, a freehand pen, connectors between anything and
  frames; tools on single keys (V H N R O D T P C F); align, distribute,
  bring to front and send to back; export as JSON and import back
  (`boardToJson`, `boardFromJson` with readable errors).
- `layeredLayout` (a small layered DAG layout with group bands, no
  dependency), `topoWaves`, `cycleThrough`, `findPath`, `lineage`,
  `edgePath`, `alignRects`, `distributeRects`.
- Contrast pairs: `fg` on each whiteboard tint over the canvas
  (`warning-soft`, `primary-soft`, `success-soft`, `danger-soft` over
  `surface-0`) and on `surface-2`.
- Demo product: a **Pipelines** app (the Fleet data platform: raw sources
  through staging and marts to reports, with runs, a flaky fuel-card API and
  an edit mode) and a **Whiteboards** app saved in localStorage.

- **`Notebook`** (beta, FB-027 Studio 2): a Jupyter-style notebook. Code,
  Markdown and raw cells; command and edit modes with Jupyter's keys
  (Shift/Ctrl/Alt+Enter, a b, m y r, d d and z, x c v, Shift+M merge,
  Ctrl+Shift+− split, o i l, i i interrupt, 0 0 restart, Alt+↑/↓, h for all
  of them); Run selected, all, above, and below; Interrupt; Restart, Restart
  and clear, Restart and run all; find and replace across cells; an Outline
  and a Variables panel; hide inputs and outputs; drag to reorder; + adds below
  the selected cell, and an always-visible row adds at the end; a status
  bar; Save with `dirty`. You supply the kernel through `onRun`.
- **`OutputView`**, `DEFAULT_RENDERERS`, `MIME_ORDER`, `TABLE_MIME` (FB-027
  Studio 4): outputs in Jupyter's shapes (streams, errors with tracebacks,
  data by MIME type). Tables, sandboxed HTML, SVG, PNG, JPEG, Markdown, JSON
  and text built in; an app's own `renderers` are tried first, so its chart
  type wins over text/plain.
- **`KernelStatus`** (FB-027 Studio 8): idle, busy, starting, restarting,
  dead or disconnected, in words and an icon, as a live status.
- **`toIpynb`, `fromIpynb`**: nbformat 4.5 in and out, collapsed state
  included; a file that isn't a notebook gets a readable error. The
  notebook's File menu opens and downloads .ipynb with them.
- `CodeEditor` `onSplit(before, after)`: Ctrl+Shift+− splits at the cursor.
- Demo product: a **Notebooks** app with a real JavaScript kernel in a Web
  Worker (shared variables between cells, top-level await, `print`, `table`,
  `bar`, `line`, `chart` drawn by Chart), autosave, rename, delete with undo.
- **`DiffView`** (beta, FB-027): line diffs of one or more files, side by
  side or inline, with added and removed counts in words, a file list,
  Previous and Next change (each change a focusable group named with its
  lines), and unchanged runs folded behind "Show n unchanged lines".
- **`MergeView`** (beta, FB-027): a three-way merge per file. Base, yours and
  theirs side by side; changes that don't overlap merge by themselves; each
  conflict is settled with Keep yours, Take theirs or Edit by hand (in a
  `CodeEditor`). A live count of unresolved conflicts, Previous and Next
  conflict, and a Merge button that stays disabled until it reaches zero,
  with the reason shown beside it. `onMerge` gets each file's merged text.
- `diffLines`, `diffStats`, `diffBlocks`, `splitLines`, `merge3`,
  `applyMerge`, `conflictCount` (in `textDiff.ts`): the same diff (Myers)
  and merge (diff3) the views draw, for servers and tests.
- Contrast pairs `fg` and `fg-muted` on `danger-soft` (removed lines).

- **CSP nonce for CodeEditor** (FB-026). `cspNonce` prop, or one app-wide
  `<meta name="csp-nonce" content="…">` read by `cspNonce()`; passed to
  CodeMirror's `EditorView.cspNonce`, so the editor is styled under
  `style-src 'self' 'nonce-…'` with no `unsafe-inline`.
- **`initTheme({ theme, density, brand })` defaults per app** (FB-027). The
  person's saved choice still wins; invalid saved values are ignored.
- **Status vocabulary in the design system** (FB-027): `STATUS_WORDS`,
  `STATUS`, `statusMeta`, `StatusTag` (intent + icon + word; running spins,
  still under reduced motion) for lifecycle, run, freshness and publish words.
  Patterns › Status vocabulary.
- **`Markdown` `allowSchemes`** (FB-027): extra link schemes such as `page:`;
  `javascript:`, `vbscript:`, `data:`, `file:` and `blob:` are never allowed.
- **`Table` `numeric` columns** (FB-027): right-aligned header and cells, never
  wrapped (figures were already tabular).
- **Chart rules** (FB-027): "Other (n)" uses the grey tone; axis naming;
  `textOn` for text on shaded cells. Charts › Overview › Rules.
- **Eleven field kinds for data platforms** (FB-027): `identifier` (mono,
  Copy), `bytes`, `duration` (typed "2h 15m"), `code`, `json`, `version`,
  `run` (status, progress, time taken, ticking), `schedule` (cron in words),
  `marking` (never editable), `files` and `schema` (a filterable table).
  Value types `VersionValue`, `RunValue`, `MarkingValue`, `FileRef`,
  `SchemaColumn`; helpers `formatBytes`, `formatDuration`, `parseDuration`,
  `cronText` (Patterns › Data formatting).
- **Withheld and locked values** (FB-027). `withheld(reason)` from a field's
  `value()` reads "Withheld" and why, never "None"; sorts last, matches no
  filter, has no editor. `FieldDef.locked(record)` makes a field read-only for
  this person, with a lock and the reason; bulk changes skip those records and
  say how many.
- **Audited actions and a record kind's own tabs** (FB-027). `RecordAction`
  `confirm.reason` asks why (refused under `min` characters) and passes it to
  `run`; `verify` on actions and transitions runs a last check (step-up
  sign-in, policy) whose refusal is shown. `RecordPage` `tabs` (`RecordTab`)
  and `history.label` ("Versions").
- **`Table` paging, search and toolbar** (FB-027): `pageSize` (with
  `page`/`onPageChange`) shows "1–25 of 340" and Previous / Next; `search`
  filters by `text(row)` or hands the query to a server; `total` makes the
  table server-driven (rows are the page the server sent); `toolbar` slot.
- **`Stat` `tag`** (FB-027): a classifying word (a Tag or StatusTag) on the
  note line.
- **tokens.json is a versioned contract** (FB-027): `$schema:
  "noodle-tokens/1"`, the stable names listed in `TOKENS-CONTRACT.md` and
  pinned by a test, and each brand's `chart` set (or `'{dataviz}'`).
- **Compartment access cue and the record's marking** (FB-027).
  `FieldOption.access: 'denied'` shows a lock and "No access" and unlinks a
  reference. A `marking` field leads the record header; `recordMarking()`
  gives the page banner the record's part for `highestMarking`.
- **`DateInput` and `FileInput`** (FB-027, beta). A day as 'YYYY-MM-DD' on
  the browser's own date control (offline, strict-CSP safe, clearable,
  out-of-range marked invalid); attachments with Add files and Remove. The
  date and files field kinds use them.
- **`FormSteps` and `ErrorSummary`** (FB-027, beta): multi-step forms from
  field definitions, with a step list, per-step checks, an error summary that
  takes focus and links to each field, a review with Change, Save draft and
  Submit with undo or refusal. Patterns › Records › Forms in steps.
- **`MarkingTag`, `highestMarking`, `markingRank`, `MARKING_LEVELS`,
  `MARKING_ICON`**: one item's marking, and the highest marking for the page
  banner. Timeline uses `MarkingTag`.
- **Breaking changes are listed first in a release's UPGRADE.md** (FB-027),
  from each changelog entry's `### Breaking` section.

- **Theme builder** (Foundations › Theme builder). Start from any brand, edit
  every colour in both themes, the font, radii and chart series, see it on real
  components, with contrast checked live. Export a `brands.ts` entry, CSS or
  JSON; import JSON. Backed by `themeKit` (`checkContrast`, `checkChartSet`,
  `brandCss`, `brandSource`, `brandJson`, `parseBrandJson`, `draftFrom`), which
  `npm run tokens:check` now runs too; tests prove its CSS matches the build's.
- **Chosen backgrounds.** `Background`, `BackgroundPicker`, `BackgroundSpec`
  (tone, pattern or uploaded image, scaled in the browser; nothing fetched).
  `RecordPage` `cover` (wiki page banners) and `Collection` `background` (the
  board). Text never sits on a background, so contrast holds for any image.

- **Brand chart colours.** GDS and RNDS charts use their own
  published palettes (`Brand.chart`, `BrandChart`), each colour a published step
  and validated with the palette checker in both themes. `chartColors(theme,
  brand)`, `useChartColors()`, `Chart` and `Map` follow the brand, chrome
  included. Brand fonts are the official ones: GDS uses GOV.UK Frontend's
  `"GDS Transport", arial` stack.

- **Record system** (`src/ds/record/`): `RecordSchema` and `FieldDef` with ten
  field kinds (`text`, `markdown`, `option`, `person`, `labels`, `date`,
  `timestamp`, `number`, `reference`, `checklist`) and four placements
  (`header`, `body`, `properties`, `none`). Helpers `FieldValue`,
  `FieldInput`, `fieldText`, `fieldCompare`, `fieldMatches`, `validateField`,
  `placementOf`, `SEARCH_OVER`.
- **`RecordPage`**: the one layout for a record. Header, body, `figures`,
  comments/activity/history tabs, and a side panel with an outline, Properties
  edited in place, and relations. Changes return an undo (offered in the toast)
  or `{ error }`. The editor is one form with Save, Ctrl+S, an unsaved count, a
  discard guard, Markdown beside its preview, and a "What changed?" note for
  `versioned` schemas. `readOnly` covers older versions.
- **`Collection`**: search, a filter per field, a list (sortable columns,
  bulk changes with one undo) and a board (drag or Move to, WIP limits), plus
  create from the fields marked `create`.
- **Workflows**: `Transition` on a schema (`from`, `to`, optional `ask` field
  and `confirm`), run the one way by `useTransitions` (ask, confirm, run, toast
  with Undo) and shown by `TransitionButtons`; `transitionsFrom` lists what a
  status allows. RecordPage offers them first among its actions.
- **`Collection` queue view**: a tab per status with counts (`stage`,
  `onStageChange`, `emptyStage`), bulk transitions on ticked rows, and a peek
  drawer that closes once the record has moved on. Past `LARGE_COLLECTION`
  (200) records the list is the virtualised DataGrid. `exportName` adds CSV
  export of what is shown; "/" focuses search; `createDefaults` pre-fills new
  records; `schema.sort` sets the opening order.
- **`Table`**: arrow keys, Home and End move between clickable rows.
- **`Backlog`**: records in ranked sections (sprints and the backlog,
  releases). Drag to rank or move, tick several and Move to, or a row's Move
  menu from the keyboard; every move goes through `onMove` and offers Undo.
  `BacklogSection`, `BacklogProps`.
- **Transitions ask for several values**: `ask` takes `FieldDef[]`; `run` gets
  `{ key: value }`, and the form starts from the record's own values. Dialog
  titles don't repeat the kind ("Complete Sprint 24?").
- **Record actions can ask**: `RecordAction.ask` (`RecordAsk`: title, fields,
  `submit` returning undo or `{ error }`); `run` is optional with it.
- **Suite navigation**: `AppLauncher` (the 9-dot button: a grid of apps, recent
  things across apps, links), `ContainerSwitcher` (heads an app's sidebar: which
  project or space, switch or create) and `NavHeading`. `AppBar` shows the
  launcher for `apps` and takes `recent` and `links`. `Popover` takes `label`.

- **`Combobox`**: a searchable picker for long lists; used automatically past
  12 choices.
- `PageHeader`, `PageSection`, `CommentThread`, `MarkdownDocument`, `Outline`,
  `markdownOutline`, `TextArea`, `Avatar`, `initialsOf`, and time helpers
  (`ClockContext`, `useNow`, `relativeTime`, `formatDate`, `formatDateTime`,
  `formatDay`). `tokenizeMarkdown` is CodeEditor's default for Markdown.

- **Brand themes**, a third token tier beside light and dark: Noodle
  (default), GDS, Navy Digital, Royal Navy Design System, Army and RAF.
  `data-brand="<id>"` on `<html>` or any wrapper re-skins the semantic colours
  in both themes, `--font-sans` and `--radius-sm/md/lg`, with no component
  changes. `useBrand()`, `BRANDS`, `BRAND_BY_ID`, `BrandId`, `Brand`,
  `BrandPalette`, `brandTokens()`, `brandSelector()`, `DEFAULT_FONT`;
  `initTheme()` applies the saved brand. Each brand states its source and
  fidelity (GDS and RN Design System published; Navy Digital derived; Army and
  RAF approximate). No crests, logos or restricted typefaces; GDS uses Arial.
  Three GDS values moved to pass contrast, listed on the page. Lato (SIL OFL)
  bundled for the Navy brands. New Foundations › Themes and brands page; brand
  pickers in the docs header and the demo user menu. `tokens:check` checks
  every pair in every brand and theme; `audit:contrast` takes `AUDIT_BRAND`.
  Charts keep Noodle's palette and chrome.

### Breaking

- **Removed the Army, RAF and Navy Digital brands.** Army and RAF publish no
  web palette or typeface, so their values were approximations; they return
  when official guidelines are supplied. Navy Digital was our own darker
  mapping of RNDS, not a published system. `BrandId` no longer has `army`,
  `raf` or `navy-digital`; `data-brand` with those values now falls back to
  Noodle's own look. The `approximate` fidelity is gone; `derived` now marks
  brands made in the theme builder. **To adopt:** remove those ids from your
  code and stored settings (`setBrand('noodle')`).
- **`STATUS_SERIES` and `tokenHex` moved into `src/ds`** (`status.tsx`).
  `src/lib/status.ts` re-exports them, so Noodle's own apps are unchanged.
  **To adopt:** import them from the design system's index.

### Changed

- **GDS light: `danger-text` #be3232 and `success-text` #0e754f** (were
  #c63132 and #097850). ANSI red and green in a notebook's error output sit on
  the warning tint, where they were 4.34:1 and 4.43:1; now 4.57:1 and 4.59:1.
  The contrast contract checks text and the ANSI colours on `warning-soft`.
- **`OutputView` draws text/html in the page, not in an iframe** (FB-041). A
  srcdoc iframe takes the page's CSP, so under `style-src 'nonce-…'` pandas
  and R tables came out unstyled. HTML is now sanitised (SafeHtml) and styled
  by Noodle's tokens; HTML that runs scripts says "This output runs scripts,
  which aren't allowed here" and shows its text/plain. `metadata.height` no
  longer applies to HTML.
- Releases: a release on every green build of `main` (`.github/workflows/release.yml`). `ds:release --bump auto` takes the bump from this changelog: Breaking → minor before 1.0, Added → minor, otherwise patch, and no release when nothing is logged. A changed `src/ds` with nothing logged fails. `--dry-run` says what a release would be (run on pull requests by `.github/workflows/check.yml`); `--checked` skips the second check run. Releases are tagged `noodle-<version>` with the zip attached.

- `DataGrid`: a click anywhere on a row opens it (`onActivate`), as in
  `Table`, not only a click on its name. Links, buttons and checkboxes in a
  row still do their own thing; arrow keys still move without opening.

- **Hero backgrounds follow the pointer.** `Backdrop` takes `follow`: the
  pattern shows only as fog round the pointer, stronger the closer it is. The
  fog is a trail of soft blobs, each chasing the one ahead at the `slow`
  duration, so wiggling the pointer smears it and it drifts back together when
  the pointer stops. Hidden under reduced motion and on touch-only screens. The docs home uses it; its background menu is gone,
  replaced by a light/dark toggle.
- The docs and README describe Noodle as the design system for operations:
  sources, pipelines, lakes, credentials and reports.

- **Light theme is less white.** The light greys keep a slight cool tint (only
  `gray.0` is pure white). The canvas, `surface-0`, sits a step below the panels
  at the new `gray.125`, so panels read as layered: `surface-1` is `gray.50`,
  `surface-2` is `gray.100` and overlays (`surface-3`) are `gray.25`. Light
  `fg-subtle` is the new `gray.675` (L 0.47), so it still passes 4.5:1 on a
  selected row over the darker canvas. Dark theme unchanged.
- The contrast contract can name a pair over a composite: in
  `primary-soft/surface-0`, primary-soft is painted over surface-0 before
  checking. New pairs check subtle and muted text on selected rows over the
  canvas, and the focus ring on overlays.
- Background tones (board backgrounds, covers) are a light tint of the canvas
  instead of a 55% chart-colour wash, so they follow light and dark and the
  surface layers. Patterns sit on the canvas, not the panel colour, so board
  columns stand out from them.
- `Background` takes `fade` (default `'none'`, as before). Collection boards
  use `'top-right'`, the docs home's hero fade; cover bands stay full. The
  demo board starts on Meander.
- A board on a background scrolls to the board's edge: the inset is padding
  inside the scroll area, so the last column is no longer cut off 12px short
  beside a strip of background (it looked as if the background covered it).
- **Charcoal brand** (`data-brand="charcoal"`): no blue. Pure greys and
  near-black, a charcoal primary (black buttons in light, light grey in
  dark), green, amber and red for meaning. Links and the focus ring stay
  blue. Passes every contrast pair in both themes.
- **Hide the sidebar.** From lg, Hide navigation at the foot of the AppShell
  sidebar hides it, leaving a slim strip with Show navigation. Remembered
  between visits (`NAV_COLLAPSED_KEY`), or controlled with `navCollapsed` and
  `onNavCollapsedChange`. The app launcher is always the first thing in the
  app bar (far left); below lg the navigation menu button is at the far
  right, so they never share a corner.
- **A background behind the whole app.** `AppShell` takes `background`: it
  runs behind the page with the top-right fade, and the sidebar turns to
  glass (the new `surface-glass` token, panel colour at 90% with a blur) so
  it shows through. `usePersonalBackground()` keeps a person's choice in
  localStorage (`PERSONAL_BACKGROUND_KEY`), and `BackgroundChoices` is the
  picker's content for use in a dialog. The demo's user menu has
  Background….
- **Page bodies sit on cards**, so a background never has text on it:
  `PageSection` is a card with its heading in a strip inside it (`flush` for
  edge-to-edge lists), the record page's properties, relations and edit
  form are cards, and a `Collection`'s toolbar, summary and list are cards.
  A Collection background runs behind the whole body, not just the board.
- `Collection`'s Background button is gone: Background… is in the header's
  ⋯ menu, with your own items from the new `menu` prop.
- **Board cards have a ⋯ menu** instead of arrow buttons: Move to (a
  submenu of columns) and the new `recordActions(record)` commands, run like
  a record page's actions (confirm, reason). `RecordAction.run` may return a
  `ChangeResult` with `undo`, shown as a toast with Undo.
- **Sub-tasks on the board.** When cards show a checklist field, a Sub-tasks
  toggle lists each card's items under it, tickable in place.
- Card IDs on a board use the link colour (`primary-text`); avatar initials
  are neutral (`fg-muted` on `surface-2`), not link-coloured.
- New layer `behind` (z -1) for decoration under page content inside an
  isolate parent; `Background` uses it, so content needs no wrapper.
- The contrast contract can composite over the worst case: in
  `surface-glass/black`, the glass is painted over pure black (and `/white`
  over white). Text tokens are checked on glass over both.
- `npm run audit:contrast` takes `AUDIT_BACKGROUND=pattern:grid` (or
  `tone:…`) to run with an app background and check that no visible text sits
  on it without a card at least 85% opaque behind (`text-on-background`).
- **Done reads as done on a board.** A column whose option has
  `intent: 'success'` gets a green-tinted header and icon, and each of its
  cards a green left edge and a tick. Other columns' icons take their
  intent's colour. New contrast pairs cover the tick, the edge and the
  header text.
- Board columns stretch to share the width, between 16rem and 24rem (were a
  fixed 18rem), so a typical board fits without scrolling sideways.
- Map controls use Noodle's focus ring instead of MapLibre's light-blue glow,
  which was under 3:1 on light surfaces.
- **Rows highlight the same everywhere.** A `Table` row you can tick or open
  highlights on hover (before, only openable rows did), ticked rows stay
  highlighted, as in `Backlog`. A `Collection` list row opens its record when
  clicked anywhere, not just on its title.
- `Backlog` rows drag only by the grip on the left; a click anywhere else on
  a row (not its checkbox, link or menu) opens the record.
- `TextArea` shows the focus outline (it had `outline-none`).
- `TextArea` is a Field control: a surrounding `Field`'s label, description
  and error now belong to it (before, the label wasn't tied to it).
- `npm run check` writes `src/ds/VERSION` and `MANIFEST.json`, so they always
  match `package.json` and the files (FB-025). VENDORING says to copy a
  release folder, and how to run its check in CI.
- `referenceLine()` returns a typed `ReferenceLine` that ECharts' `markLine.data`
  accepts without a cast.
- `AppBar`'s app switcher is the `AppLauncher` popover, not a menu.
  `AppSwitcherItem` is deprecated; use `LauncherApp` (same shape).
- `DocumentFrame` copies `data-brand` (with theme and density) onto itself in
  full screen.
- `Table` column `width` is also a minimum, so wide tables scroll rather than
  squeeze.

### Fixed

- Chart: the hover band (`axisPointer` shadow) and crosshair now draw behind the marks. Before, an opaque band covered the hovered row or column, so bars vanished on hover.

## 0.8.0

Fully documented, evidenced and proven; the first release built on feedback
from a project using Noodle (FEEDBACK.md).

### Added

- **`Backdrop`**: five optional brand backgrounds drawn from the logo
  (`meander`, `grid`, `dots`, `strands`, `glow`), each fading into the surface
  (`fade`), in tokens, decorative and hidden from assistive technology. New
  Foundations › Backgrounds page. The homepage hero uses it, with a picker
  that remembers the reader's choice, including none.
- **`DocumentFrame`** (beta, FB-023): a framed document viewer: bordered
  scrolling body (a focusable, labelled region), header with `title`, `meta`
  and `actions`, footer, marking bands top and bottom (`marking` or your own
  bands), and full screen that keeps theme, density and surfaces. Popups
  opened inside a full-screen frame render inside it. Prints whole, with the
  bands on every page.
- **`Timeline`** (beta, FB-024): a vertical, selectable history of versions or
  revisions. Label, `<time>` timestamp, a state tag (published, withdrawn,
  draft, each with an icon), optional marking tag; the current item is marked;
  listbox with ↑/↓, Home/End, Enter or Space.
- **`DataGrid`, `exportCsv`, `toTsv`, `defuseCell`, `downloadText`**
  (FB-008): virtualised grid with Table's column shape plus `value`, `width`
  and `filter`. Sortable, resizable and pinned columns; text, number-range and
  enum filters shown as removable tags; keyboard row navigation with
  `aria-activedescendant`; an active row plus checkbox multi-select;
  Ctrl/Cmd+C copies TSV; card mode below `stackBelow`. `exportCsv` is RFC 4180
  and defuses formulas. The workspace and demo grids now use it.
- **`PanelGroup`, `ResizablePanel`, `SplitPane`, `usePanelRef`** (FB-012):
  resizable layouts with min/max, collapse, sizes saved per `autoSaveId`, and
  keyboard resizing. `PanelResizeHandle` gains `label` and `disabled`, an
  explicit focus ring, and no animation under reduced motion.
- **`CommandPalette`** (FB-016): the ⌘K palette, generic: groups of actions
  with icon, shortcut, keywords and disabled; `hotkey` configurable. The
  workspace and demo palettes now use it.
- **`Map`, `geojsonByZoom`, `choroplethBands`** (beta, FB-009): MapLibre,
  loaded on first use. Choropleth banded on the sequential or diverging chart
  colours ("No data" drawn), points, hover tooltip, `onFeatureClick`, legend,
  keyboard pan and zoom with a visible hint, theme re-styling, `bounds`. The
  app supplies `style` (URL, style object, or `'blank'` for no tiles); an
  air-gapped app must not rely on the default token. The MapLibre control
  styles moved into `base.css`.
- **Chart** (FB-010): `renderer` ('canvas' | 'svg'); `chartToImage(chart,
  { type, pixelRatio, background })` returns a PNG or SVG data URL; `table`
  adds a "Show as table" toggle (`'auto'` derives it with `chartTable`);
  `maps` registers GeoJSON before the option is set.
- **`Tree`** (beta, FB-013): WAI-ARIA tree with roving focus; arrows,
  Home/End, `*`, type-ahead, F2 rename; lazy children (`loadChildren`) with a
  retry row; single, multiple or no selection; move by drag or Cut/Paste;
  virtualised, row height follows density.
- **`Markdown`, `parseMarkdown`, `safeUrl`** (FB-014): Markdown in Noodle
  type, safe by default (raw HTML as text; http(s), mailto, relative and
  raster data URLs only; `resolveUrl` to rewrite or block). Tables use
  `Table`, links use `Link`; a `components` map overrides any part. The docs
  site's Changelog and Contributing pages now use it.
- **`AppShell`, `AppBar`, `NavList`, `useAppShell`** (beta, FB-020): the
  product frame: banner and bar slots, app switcher, user menu, nav with
  counts and groups (sidebar from lg, drawer below), skip link and landmarks;
  `header` and `sidebar` layouts.
- **`Stat`, `StatGroup`, `Sparkline`** (FB-006): key figures with a tabular
  value, unit, a note whose intent always comes with an icon or trend arrow
  (and a hidden "Up"/"Down" word), and an optional sparkline. `StatGroup` is
  one `<dl>`; its columns follow the container width.
- **`MarkingBanner`** (FB-007): protective marking strip with caveats, top or
  bottom, sticky; `markingIntent` maps the level to an intent and icon. Repeats
  on every printed page.
- **`Link`** (FB-019): link style and focus ring, `underline="always"` in
  running text, `external` (icon, rel, "opens in new tab"), `render` for
  router links.
- **`QRCode`, `encodeQR`** (FB-017): offline encoding to SVG with a quiet zone,
  error correction L–H, always dark on light; the value shown as copyable text.
  New dependency: `qrcode-generator` (MIT).
- **`Frame`** (FB-015): sandboxed iframe with a required title, spinner while
  loading, auto-height from `noodle:height` messages, Retry on timeout or error.
- **`FilePreview`, `fileKind`** (FB-018): PDF or image in a panel with
  Download and Open in new tab, falling back to a link.
- **`CodeEditor`** (beta, FB-011): CodeMirror 6, loaded in its own chunk on
  first use. Controlled `value`/`onChange`; `language` (python, r, sql,
  markdown, plain) for comments and indentation and an app-supplied `tokenize`
  for highlighting; line numbers, undo, find and replace, bracket matching,
  auto-indent, toggle comment; `onRun` (Shift+Enter), `onRunInPlace`
  (Ctrl/Cmd+Enter), `onEscape`; async `complete` and `signature`; `readOnly`.
  New dependencies: `@codemirror/*`, `@lezer/highlight` (MIT).
- **Table** sorting, selection and row labels (FB-002): `sort` on columns
  (header buttons with `aria-sort`; a Sort picker when stacked), `defaultSort`
  or controlled `sort`/`onSortChange`, `selection` (row checkboxes,
  select-all, tinted ticked rows), `rowLabel`, and `limit` (first N rows
  after sorting, with a Show all button). Empty values sort last.
- **Chart gallery complete** (FB-001): all 107 styles in 15 families drawn,
  each with a live example and code, including Maps (MapLibre) and Campaign
  pages.
- **Evidence** page (Resources): the last result of every check (tests, docs
  coverage, token contrast, rendered-page contrast, lint and its opt-outs),
  read from `src/design/generated/evidence/*.json`.
- **Test suite** (`npm test`, part of `npm run check`): components, keyboard
  and focus, Table, tokens, charts, axe on every component, docs coverage
  (every export documented, every component page complete) and the chart
  gallery (every catalogued style drawn).
- **Vendoring contract** (FB-021): `src/ds/VERSION` and `src/ds/MANIFEST.json`
  (sha256 of every file) written by `npm run ds:manifest` in each build;
  `src/ds/VENDORING.md`; `ds-lint` takes `--root`, `--src`, `--ds` to lint an
  app with a vendored copy, and `--evidence` to write JSON.
- **Bundled fonts** (FB-022): Inter and JetBrains Mono as variable woff2 in
  `src/ds/fonts/` with their OFL licences. Nothing is fetched at runtime.
- API tables for the theme hooks (Getting started), the logo components and
  the chart helpers (Charts → Overview); `chartColors`, `contrastRatio` and
  `textOn` exported.

### Changed

- **The contrast rule** (WCAG 2.2 AA, as rendered): in Contributing and on
  Resources → Accessibility. All text under 24px/18.66px bold needs 4.5:1,
  including `fg-subtle`; boundaries, focus rings and meaningful graphics 3:1.
  New `npm run audit:contrast` (Chrome + axe-core over every route, both
  themes, 1440px and 375px, plus focus rings and chart-theme text) and
  `npm run verify` (check + build + audit).
- **`fg-subtle` (light)** moves from `gray.600` to a new `gray.650` step
  (L 0.49): 4.19 → 5.16:1 on `surface-2`, 4.84 → 5.97:1 on `surface-1`. Its
  `CONTRAST_PAIRS` minimum rises from 3:1 to 4.5:1 and it is now checked on
  surface-0 to 3, hover, primary-soft and field. `fg-muted` on
  `surface-active` is added.
- **`Tag`** (minimal) lays its tint over an opaque `surface-1` base (new
  `PILL` classes in `intent.ts`), so tags keep their checked contrast inside
  selected, hovered or tinted rows.
- **Focus rings** on solid buttons, checkboxes, radios and switches sit fully
  outside the control (`outline-offset: 1px`), so they never land on the fill.
  `TabsPanel` shows a focus ring (it had none).
- Menu item shortcuts use `fg-muted` (primary-fg when highlighted) instead of
  `opacity-70`; `Table` card-mode labels use `fg-muted`; the map attribution is
  opaque at every width.
- **New logo**: a primary-blue tile holding one thin noodle drawn as an N,
  in the icon set's line weight, with "Noodle" in Inter semibold. Colours are
  the `--primary` / `--primary-fg` tokens. Same `Logo` / `LogoMark` API.
- Tabs scroll sideways when they overflow and never wrap (FB-003).
- Checkbox hit area is 24px, 44px on touch screens; drawn size unchanged
  (FB-004).
- Stacked Table rows mark the open row with `aria-current` (list items can't
  be selected); table rows keep `aria-selected`. Select rows with
  `[data-row]`.

### Fixed

- The docs site and the workspace now have a `main` landmark. `AppShell`
  gains `embedded` for previews inside another page (no landmarks, no skip
  link), used by its own docs example.
- DataGrid: a fast second filter edit no longer drops another active
  filter; `onRowCount` no longer crashes on unmount.
- Chart's accessible name is its `label` again (ECharts' generated
  description was replacing it), and SVG output is valid (quotes in the
  font family broke it).
- DataGrid card mode opens a row on one tap (`onActivate`) (FB-005).
- Demo: undoing a bulk change restores only the orders it changed, not later
  edits.
- `formatChange` and `changeTone`: a change that rounds to 0.00% has no sign
  and no colour.

## 0.7.0

Charts: every visualisation style in the analysis library.

### Added

- **`Chart`**: Apache ECharts in the Noodle look. Takes any ECharts option;
  the theme (built from tokens) styles axes, grid lines, tooltips, legends,
  sliders and every series type. Follows the theme, resizes with its
  container, no animation under reduced motion, and loads ECharts in its own
  chunk on first use.
- **`ChartFigure`** (title that states the finding, subtitle, source),
  **`useChartColors`** and **`referenceLine`**.
- **Chart colour tokens** by job: 8 categorical (validated for colour-blind
  separation and contrast in both themes), 7 sequential, 7 diverging and 7
  meaning tones (red, orange, yellow, green, blue, grey, purple), plus a
  reference colour. CSS variables `--chart-1…8`, `--chart-seq-*`,
  `--chart-div-*`, `--chart-tone-*`, `--chart-reference`.
- **Charts section** in the docs: an overview with the rules and colours, and
  the Deviation family drawn in full (when to use each style, a live example
  and its code). The catalogue lists all 107 styles in 15 families; the rest
  were drawn in 0.8.0 (FB-001).

## 0.6.0

Every screen works on a phone.

### Added

- **`Table`**: rows and columns that stack into single-column cards when their
  container is narrower than `stackBelow` (default 560px). Columns choose where
  they go in the card: `title`, `leading`, `trailing` or `hidden`.
- **`useContainerWidth`**: a container's width, kept current by a
  ResizeObserver, for layouts that change shape with their container.
- **`Drawer`**: a panel sliding in from the left (navigation) or right
  (details), used for sidebars and inspectors below `lg`.
- **Patterns → Responsive layouts**: breakpoints, container-first sizing, the
  page shell on phones, and the `hidden` + `flex` trap.

### Changed

- Docs site: header controls fold into a Menu button and navigation drawer on
  phones; page padding is 16px below `sm`. Every docs table stacks on phones.
- Workspace: one view at a time on phones (grid, map, timeline, details), the
  DataGrid shows cards when narrow, and the toolbar overflows into a Menu.
- Demo and homepage: single-column layouts, drawers and stacking tables.

## 0.5.0

Identity, a front door and a demo product.

### Added

- **Logo.** `Logo` and `LogoMark` components, a favicon, and a Foundations →
  Logo page (construction, size, clear space, misuse).
- **Homepage** at `#/design`: what the system is, a live showcase that follows
  the theme and density switches, sections, principles and build guarantees.
- **Demo product** at `#/demo` ("Noodle Fleet"), built only from the system:
  overview dashboard, asset list and detail, dispatch approval queue, settings.
- **Type tokens `xl` (24px) and `2xl` (36px)**, for landing pages only.

## 0.4.1

App fixes found while writing the patterns docs.

### Fixed

- **Grid keyboard selection.** The grid is one tab stop: ↑/↓, Page Up/Down,
  Home/End move the selection and Esc clears it. Uses
  `aria-activedescendant`. The grid scrolls to keep the selection in view when
  another view (map, palette) selects a row.
- **Consistent number formats.** All views use `src/lib/format.ts`: whole
  dollars, grouped counts, and signed change with a true minus and `%`
  (the grid column showed no unit, and currency had cents in some views).
- Tabs show a keyboard focus ring.
- `ConfirmDialog` can't be dismissed while its action is running.
- `useToast()` returns a stable function.

## 0.4.0

The system becomes a system: one token source, documented foundations,
patterns and governance.

### Added

- **Three-tier tokens.** Primitives (`tokens/primitives.ts`) → semantic
  (`tokens/semantic.ts`) → generated `generated/tokens.css` and `tokens.json`.
  Build with `npm run tokens:build`.
- **Density.** `compact`, `default` and `comfortable`, set with `useDensity()`
  and the `data-density` attribute. Control, row, header and bar heights
  follow it. `useSize()` gives a size in pixels for virtualised lists.
- **Motion tokens.** `--duration-instant|fast|base|slow` and
  `--ease-standard|enter|exit`. Durations become 0 under
  `prefers-reduced-motion`.
- **Elevation tokens.** `shadow-elevation-0…3`, per theme.
- **Layer tokens.** `--layer-sticky|backdrop|modal|popover|toast|tooltip`.
  Popovers sit above modals, so menus and selects work inside dialogs.
- **`text-3xs`** (10px) for keyboard hints only.
- **`MenuRadioGroup`, `MenuRadioItem`** for picking one option from a menu.
- **Documentation site** at `#/design`: foundations, a page per component,
  patterns, token reference, accessibility checklist.
- **`npm run ds:lint`**: fails on raw colours, palette classes, raw z-index,
  shadows and durations, and Base UI imports outside `src/ds`.
- **`npm run check`**: contrast, lint and types together.

### Changed

- Light theme: `fg-subtle` and `line-field` are one step darker, to reach 4.5:1
  and 3:1 on every surface.
- Dialogs and the command palette use `shadow-elevation-3`; popovers, menus,
  tooltips and toasts use `shadow-elevation-2`.

### Removed

- The handwritten `src/ds/tokens.css` (replaced by the generated file).
- `shadow-overlay` (use `shadow-elevation-2` or `-3`).

## 0.3.0

### Added

- Component library on Base UI: Button, IconButton, ButtonGroup, TextInput,
  NumberInput, Field, Checkbox, Switch, RadioGroup, Select, Menu, Popover,
  Tooltip, Dialog, ConfirmDialog, Tabs, Tag, Kbd, Legend, Callout,
  NonIdealState, Spinner, ProgressBar, Toast, Panel, Toolbar, PropertyList.
- Light theme.
- Single-page component gallery.

## 0.2.0

### Added

- Map view and timeline view, with status colours validated for colour-vision
  deficiency.

## 0.1.0

- First tokens (dark theme) and the workspace layout.
