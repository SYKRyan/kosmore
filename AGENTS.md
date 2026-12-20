# Project conventions

Follow all existing patterns, conventions, UX, and user expectations at all times. Do not re-invent the wheel and never introduce a new way of doing things without asking for human guidance first.

## Concurrent work

When you discover a blocker, check for other running sessions working in this repository or on the affected dependency. Coordinate with the relevant sessions before changing their work. Identify the affected files and agree on who will handle shared edits, version bumps, builds, and tests. Continue independent checks and verify that the blocker is resolved.

## Handoff instructions

Before handing off extension changes for manual testing:

1. Increment the patch version in both `package.json` and `public/manifest.json` (for example, `1.5.0` to `1.5.1`). Keep the two versions identical.
2. Run `pnpm build` from the repository root to regenerate `dist` from the updated source.
3. Verify that `dist/manifest.json` reports the new version. The browser and KosMore Settings display this manifest version.
4. Report the new version in the handoff and point the tester to `dist` to load or reload the unpacked extension.

## Browser tests

Install Playwright’s pinned Chromium with `pnpm exec playwright install --no-shell chromium`, then run `pnpm test:browser`. On Windows this runs Chrome for Testing with temporary profiles. Use `KOSMORE_CHROMIUM_EXECUTABLE` only when explicitly testing a different browser.
