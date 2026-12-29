# perfect-freehand 1.2.3 (vendored)

Pressure-sensitive freehand strokes for the Whiteboard pen, by Steve Ruiz. MIT: see `LICENSE`.

Source: the TypeScript sources embedded in the npm package's source map (`dist/esm/index.mjs.map`) of
`perfect-freehand@1.2.3`, unchanged, plus `types.ts` from its `dist/types/types.d.ts`. Vendored rather than
added as a dependency so apps that drop in a Noodle release need no new package (no runtime fetch, nothing
to allow-list beyond the MIT licence). To upgrade, repeat with the new version and run `npm run check`.
