# Command Center SDK Repository Instructions

## Repository Boundary

- This repository owns two public npm packages, `@dev-mainsequence/command-center-sdk` and
  `@dev-mainsequence/command-center-ai` (SDK ADR 012 in `docs/packages/adr/`), and one public Python
  package, `mainsequence-command-center` in `command-center-python/` (SDK ADR 021), with their
  examples, contracts, documentation, tests, skills, and release tooling.
- The Python package implements the backend contracts of `command-center-sdk/contracts/` and never
  defines one. It depends on Pydantic, and on FastAPI only in its `fastapi` extra; never on a
  library built for one domain or on the platform's SDK.
- Command Center AI depends on the SDK as a peer. The SDK depends on nothing of it: nothing under
  `command-center-sdk/` may import it or reach into `command-center-ai/`, and only the SDK's two
  general skills and their guides may name `@dev-mainsequence/command-center-ai`, to send someone who
  needs AI capabilities to it, as often as the allowlist of `scripts/check-package-direction.mjs`
  says. `npm run check` fails otherwise.
- Do not add Command Center product application code, authentication, persistence policy,
  deployment configuration, or application environment files. Product routes and backend
  transports stay out of the SDK package; Command Center AI is bound to the platform's routes by
  design. The one credential the SDK handles is the developer's machine session of SDK ADR 017: its
  Node-only CLI signs a developer in, and the `/vite` dev-server plugin reads that session. No
  browser entry point holds a credential or gains authentication code.
- Consumers must use declared package exports. Do not introduce aliases into repository source or
  imports from `dist`.

## Documentation

- Every major SDK module must include a nearest `README.md` describing purpose, public entrypoints,
  dependencies, behavior, and maintenance constraints.
- Update `command-center-sdk/README.md`, the relevant guide under `command-center-sdk/docs/`, and
  consumer examples whenever a public surface changes.
- Keep repository release and compatibility policy, and decisions about the repository itself,
  under `docs/packages/`.

## SDK Maintenance

- Follow `command-center-sdk/.agents/skills/maintenance/SKILL.md` after every SDK change, and
  `command-center-ai/AGENTS.md` after every Command Center AI change.
- Run package boundary validation, type checking, tests, packed-consumer verification, and package
  size checks before release.
- Framework-neutral modules must not import React or browser-only code.

- After a change to `command-center-sdk/contracts/`, or to the parsers in `src/resource/` or
  `src/guide/`, build the SDK and run the tests of `command-center-python/` as its `README.md` says.

## Compatibility And Storage

- Treat exported identifiers, contract IDs, schema IDs, protocol versions, theme IDs, and persisted
  fields as compatibility boundaries.
- Any serialized resource or iframe contract change
  requires explicit migration coverage and a backend/storage impact assessment.
