# Mobile content (MOB3b)

The N5e Character Builder phone app (separate project, `n5e-mobile`) takes its rules content from this System. King approved this on 2026-12-28: players are told when an update is available and choose when to install it.

- `tools/build-mobile-content.mjs` turns `packs/_source` into one JSON file per compendium plus `manifest.json`.
- `.github/workflows/mobile-content.yml` runs after every release and publishes the newest release's content to the `mobile-content` branch. That branch is generated: never edit or merge it.
- Nothing extra is needed when releasing. Content edits reach the app with the next release.
- Rules code isn't sent this way. A change to `module/` needs a new app version, made in `n5e-mobile` with `npm run sync`.
- Raise `FORMAT` in the tool only when older apps can't read the package. They then tell the player to update the app.
