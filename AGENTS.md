# Repository Guidelines

## Project Structure & Module Organization

The repository currently contains the design in `FLAGGUARD_BLUEPRINT.md`. Milestone 1 covers the MERN scaffold, MongoDB setup, seeded flags, REST evaluation, and React user debugger. Use this planned layout as implementation begins.

- `server/src/domain/` holds pure evaluation and bucketing functions. Keep Express, Mongoose, and database calls out of this layer.
- `server/src/routes/` validates inputs and delegates to `services/`. Keep schemas in `models/` and demo records in `seed/`.
- `server/tests/unit/` and `server/tests/integration/` separate domain tests from API tests.
- `client/src/` contains pages, reusable components, and the API client. Keep UI tests beside their components. Render the server’s decision and trace without recalculating them in React.

## Build, Test, and Development Commands

The npm workspaces and scripts are planned. Once scaffolded, run these commands from the repository root with MongoDB available.

| Command | Purpose |
| --- | --- |
| `npm install` | Install both workspaces’ dependencies. |
| `npm run dev` | Start Express on port 5000 and Vite on 5173. |
| `npm run seed` | Insert missing demo records without overwriting edits. |
| `npm test` | Run the automated test suites. |
| `npm run build` | Build the production client. |

## Coding Style & Naming Conventions

Use JavaScript ES modules, two-space indentation, double quotes, and semicolons. Use PascalCase for models and React components (`Flag.js`, `TraceViewer.jsx`), camelCase for functions and services, and lowercase kebab-case for flag keys. No formatter or linter is configured yet.

## Testing Guidelines

Use Vitest with `*.test.js` or `*.test.jsx` filenames, Supertest for HTTP requests, and React Testing Library for UI behavior. Cover stable buckets, rollout boundaries, override precedence, canary caps, and missing-context fallback. Verify equivalent GET and POST requests return identical decisions. Restrict database cleanup to `flagguard_test`.

## Configuration & Security

Keep credentials in local `.env` files. Commit sanitized `.env.example` files only. Validate inputs with Zod and reject unsafe nested attribute keys.

## Commits & Pull Requests

Git history contains only `first commit`. Use short imperative subjects such as `Add deterministic rollout tests`. Describe the behavior change, link relevant issues, report test and build results, and include screenshots for visible UI changes.
