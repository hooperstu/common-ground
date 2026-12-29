# Using Noodle in another project

Noodle is not published to a registry. A release is one folder you drag into your project; upgrading is dragging in the next one (FB-021).

## 1. Release (in Noodle)

**Cadence:** every green build of Noodle's `main` is a release, so nothing waits in Unreleased for you. Each one is tagged `noodle-<version>` on GitHub with its zip and its `UPGRADE.md` as the notes; `releases/index.json` lists the newest. The version follows the changelog: a release with `### Breaking` bumps the minor version before 1.0 (major after), one with `### Added` the minor, anything else the patch. Take them as often as suits you; `UPGRADE.md` covers every change since the version you have.

By hand, as the workflow does:

Log the change under `## Unreleased` at the top of `src/ds/CHANGELOG.md`, then:

```bash
npm run ds:release -- --bump patch   # or minor, major (see CONTRIBUTING › Versioning)
```

It refuses if `npm run check` fails or `src/ds` looks half-done (a module nothing imports, an empty `## Unreleased`, a changed system under an already released version). Otherwise it bumps `package.json`, renames `## Unreleased` to `## <version> (<date>)` and writes:

- `releases/noodle-<version>/`: the whole system (src/ds without tests), `VERSION`, `MANIFEST.json` (sha256 of every file), `README.md`, `UPGRADE.md` (changelog and files changed since the previous release), and `scripts/ds-lint.ts` and `scripts/check-release.ts`.
- `releases/noodle-<version>.zip` (and a copy in `public/releases/` for the docs' download link). Zips are not committed; the folders and `releases/index.json` are.

`npm run ds:release` without `--bump` builds the version already in `package.json` (rebuilding an existing release is allowed only if nothing changed).

## 2. Adopt (in your project)

Drop the folder in as-is, for example as `src/vendor/noodle/` (rename `noodle-<version>` to `noodle`, or unzip the zip, which already holds `noodle/`). Then:

1. In your CSS, after Tailwind, tokens first: `@import './vendor/noodle/generated/tokens.css';` then `@import './vendor/noodle/base.css';` (fonts are bundled; nothing is fetched). base.css includes `.noodle-content`, Noodle's look for plain HTML (report pages, srcdoc frames); for GOV.UK class names inside it, also `@import './vendor/noodle/content-govuk.css';` after base.css. See Foundations › Content style.
2. Import components from the folder: `import { Button, Table } from './vendor/noodle'`.
3. Set `data-theme="dark|light"` and `data-density="compact|default|comfortable"` on `<html>`.

Peer dependencies: React 19, Tailwind v4, `@base-ui/react`, plus `echarts` for `Chart` and `maplibre-gl` for `Map`; versions are in Noodle's `package.json`. If your TypeScript config has no Node types, exclude `src/vendor/noodle/scripts`.

Bundled third-party code: `third-party/perfect-freehand/` (the Whiteboard pen's ink), MIT, copied unchanged with its `LICENSE`; it needs no package.

Opt-in: the theme kit. `themeKit.ts` (`checkContrast`, `brandCss`, `parseBrandJson`, …, the logic behind the theme builder) needs `culori`, a build-time package, so the main index never imports it. Import it on its own, `import { checkContrast } from './vendor/noodle/themeKit'`, and only if `culori` is in your dependencies. The ontology's core document (`ontology/core`, about 100 KB of JSON) is opt-in the same way. `src/ds/__tests__/runtime-deps.test.ts` proves the main index reaches only runtime dependencies.

Air gap: nothing in a release fetches from another host (Noodle's own `npm run check` runs `scripts/check-urls.ts`, which fails on any URL to another host in its source, and `npm run build` runs it over the built bundle). The `--map-style` token is `"blank"` (a plain background, no tiles). For a world basemap with nothing to serve, use the bundled one: `<Map style="outline" />`, or set the token in your CSS (`:root { --map-style: "outline" }`); it is Natural Earth 1:110m countries (public domain, 168 KB, 56 KB gzipped, `basemap/NOTICE.md`), drawn from tokens, loaded only with a map that uses it. For street detail, serve a MapLibre style yourself and pass `<Map style="/tiles/style.json" />` or set the token to it (`[data-theme="dark"] { --map-style: "/tiles/dark.json" }`); a style that has text layers needs glyphs you serve too, or label points with `htmlLabels` instead.

Fonts: Inter, JetBrains Mono and Lato are bundled under the SIL Open Font License 1.1 (`fonts/OFL-*.txt`). OFL-1.1 is not on every project's licence allow-list (it is not MIT, BSD or Apache); record a decision before shipping, or override `--font-sans` and `--font-mono` with faces you have cleared and leave the `fonts/` files unused. The OFL allows bundling and redistribution with the licence text kept beside the fonts, as it is here.

Theme and storage: with no saved choice and no app default, `initTheme()` follows the system light or dark setting (`prefers-color-scheme`). Preferences are kept in `localStorage` when the page may use it; in a sandboxed iframe without `allow-same-origin` nothing throws and choices last for the visit.

Markings: Noodle shows the marking text the app gives it and never computes it. The UK levels are the default scheme; set your own once at start-up with `setMarkingScheme([{ name, intent }, …])`, lowest level first.

Opt-in: Mermaid. The `mermaid/` folder (`MermaidDiagram`, Mermaid in and out for `Whiteboard`) needs the `mermaid` package (MIT), so the main index never imports it. Use it only if you add `mermaid` to your dependencies, and import it on its own: `import { MermaidDiagram } from './vendor/noodle/mermaid'`, or `<Whiteboard mermaid={() => import('./vendor/noodle/mermaid')} />`. `mermaid` itself still loads on first use, in its own chunks. If you don't use it, nothing in your bundle reaches it; if your TypeScript config type-checks the vendored folder, exclude `src/vendor/noodle/mermaid` as you do `scripts`. It works under a strict CSP (`style-src 'self' 'nonce-…'`, no `'unsafe-inline'` or `'unsafe-eval'`, `worker-src` not needed) once the page has `<meta name="csp-nonce" content="…">`, with no violations logged. Mermaid on its own would log them (it writes `style` attributes, adds a `<style>` without a nonce, and parses markup with inline styles through DOMPurify), so the kit wraps each render: style writes go through the CSSOM, `<style>` elements get the nonce, and markup reaches the browser's parser with inline styles set aside and put back through the CSSOM. While a diagram draws (a moment, one at a time) `Element.prototype.setAttribute`, `innerHTML`, `document.createElement(NS)` and `DOMParser.prototype.parseFromString` are wrapped page-wide; they are put back after.

## 3. Check

Drag the folder (or its `MANIFEST.json`, or a release zip) onto **Resources › Releases** in the Noodle docs. In your browser, offline, it shows your version, whether it is the latest, files changed, missing or added locally, and the changelog since. Or from your project root:

```bash
node src/vendor/noodle/scripts/check-release.ts                          # exit 1 if files drifted
node src/vendor/noodle/scripts/check-release.ts --against ~/Downloads/noodle   # vs a newer release
```

Lint your own code with the same rules Noodle keeps:

```bash
node src/vendor/noodle/scripts/ds-lint.ts --root . --src src --ds src/vendor/noodle
```

Both scripts need Node 22.6 or later (they run TypeScript directly). In CI, run the check as a step: it exits 1 when your copy drifts from its `MANIFEST.json`, so it replaces a lock file of your own.

Copy a release folder, not Noodle's `src/ds`: a release's `VERSION` and `MANIFEST.json` describe exactly what shipped. (`src/ds` carries them too, rewritten on every `npm run check`, so they describe work in progress.)

## 4. Upgrade

Run the check first: local changes are lost on upgrade, so send them back as feedback (`FEEDBACK.md`) or note them. Then delete the old folder, drop in the new one, read its `UPGRADE.md` (breaking changes come first, each with what to do), and re-run your lint and type check. Don't merge file by file.
