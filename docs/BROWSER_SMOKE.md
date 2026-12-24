# Public browser checks

Use Node.js 22 or later, Python 3 and a local `google-chrome` binary. Run from the repository root.

    npm test
    npm run build:store
    npm run build:web
    BRKTRK_WEB_DIR=dist npm run test:browser
    node scripts/qualify-modal-project-journey.mjs --locked-dist
    node scripts/qualify-modal-project-journey.mjs --locked-bogie-dist

The first browser check serves a clean build on a temporary loopback origin and runs in isolated Chromium profiles at 1210 and 390 pixels. It checks startup, verified Poly and FM packages, an empty instrument bank, slot changes, track creation and undo, piano and pad input, Play and Stop, project save, full reload, reopen and engine replacement.

The Modal and Bogie checks exercise the locked engine archives. They measure output in the browser and check instrument identity through the project file lifecycle. Keep the two release checks after the developer package build and release installation. `npm run build:store` runs both preparation steps.

For a quick test of unbundled source with the two development engines, use `npm run dev:engine` followed by `npm run test:browser`. The development build resets the local catalog. Run `npm run build:store` to restore all four engines.

A narrow Chromium viewport exercises responsive layout. Physical phone gestures, audio hardware and browser-specific file pickers need separate acceptance. See the [tracker audit](TRACKER_AUDIT.md) for a manual checklist.
