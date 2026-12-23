# Contributing

Neon Relic for Foundry VTT is in beta. Reports from actual play, fixes, documentation improvements and translations are welcome.

## Issues

Search [existing issues](https://github.com/bruceamoser/foundry-neon-relic-system/issues) first. Use the [issue form](https://github.com/bruceamoser/foundry-neon-relic-system/issues/new/choose) to report a bug or suggest a feature. Include your Foundry and Neon Relic system versions when reporting a bug. For general questions, use [GitHub Discussions](https://github.com/bruceamoser/foundry-neon-relic-system/discussions).

Keep private world data and unpublished assignment material out of public reports. Screenshots and relevant error messages are welcome.

## Getting started

1. Fork this repository and clone your fork.
2. Create a branch from `main`. For an existing issue, use `issue/<number>-<short-description>`.
3. Install Node.js 22 and run these commands from the repository root.

   ```bash
   npm ci
   npm run build
   ```

4. For local testing, link or copy the contents of `dist/` into the `Data/systems/neon-relic/` directory in your Foundry user data folder. Use a test world in Foundry VTT 14. Run `npm run dev:watch` to rebuild as you edit.

Make changes in `src/` and `static/`. The build generates `dist/`, including compendium packs and language files. See [AGENTS.md](AGENTS.md) for source file locations and build commands.

## Pull requests

- Discuss large features in an issue before starting work.
- Keep changes focused on a single issue or improvement.
- Run `npm run build`, `npm run lint` and `npm run format`.
- Test the changed behavior in Foundry when it affects gameplay or sheets. Describe what you verified and include screenshots for visual changes.
- Open a pull request from your fork against `main`. Link the related issue and describe what changed and how you tested it.

All changes to `main` go through pull requests. Bruce Moser (`@bruceamoser`) is the current code owner and reviews community contributions.
