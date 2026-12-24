## Summary
<!-- Concise bullet points describing what changed and why. -->

## Versioning & Merge Policy (MANDATORY)
> **SQUASH MERGE ONLY:** All merges into `main` and `develop` MUST be **squash merged** (`gh pr merge --squash --delete-branch`). Never create merge commits or rebase-merges into `main` or `develop`.

Select the version bump applied via `npm run version:<tier>` (see `VERSIONING.md`):
- [ ] **Primary (`X.0.0`)** — Stable release from `develop` → `main` *(resets secondary & tertiary to `0`; requires updating `src/data/changelog.ts`)*
- [ ] **Secondary (`0.X.0`)** — Feature, bug fix, user QoL, database change, or any change that could crash into `develop` *(resets tertiary to `0`)*
- [ ] **Tertiary (`0.0.X`)** — Dev QoL, static content/copy, or hotfix straight into `main` or `develop`

## Checklist
- [ ] `package.json` and `package-lock.json` bumped via `npm run version:<primary|secondary|tertiary>`
- [ ] If **Primary (`X.0.0`)**: Added `vX.0.0` release entry to `src/data/changelog.ts` (About page changelog)
- [ ] `npm run lint`, `npm run typecheck`, `npm run test` pass locally
- [ ] UI changes verified on Desktop (`1280×800`), Mobile (`360×800`), Light & Dark Mode (if applicable)
- [ ] Any new environment variables or DB migrations documented below
