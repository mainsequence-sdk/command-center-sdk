# Package Architecture and Dependency Rules

## Public topology

This repository publishes two npm packages and one Python package:

```text
@dev-mainsequence/command-center-sdk        command-center-sdk/
  navigation
  layout
  feedback
  resource
  views
  theme
  embed
  contracts

@dev-mainsequence/command-center-ai         command-center-ai/
  backend connection, session engine, chat UI, model providers
  peers: @dev-mainsequence/command-center-sdk, react, react-dom

mainsequence-command-center (PyPI)          command-center-python/
  models, builders and schemas for the SDK's backend contracts
  depends on: pydantic; fastapi in an extra
```

The SDK is a reusable dependency for Vite applications. It has no product application source,
routes, authentication state, deployment configuration, or persistence implementation.

The chat talks to the Main Sequence platform and is bound to its routes by design: it calls them
through a connection the application gives it, reads no environment variable, and stores no
credential ([SDK ADR 012](./adr/adr-sdk-012-chat-as-a-second-public-package.md)).

## Dependency direction

- Command Center AI depends on the SDK as a peer dependency, never a regular one, so an application has
  exactly one SDK: one stylesheet and one set of `cc-*` classes.
- The SDK depends on nothing of Command Center AI. Nothing under `command-center-sdk/` imports it,
  reaches into `command-center-ai/`, or tests, verifies or installs it, and the SDK's manifest lists
  it in no dependency field. The SDK's two general skills and their guides name
  `@dev-mainsequence/command-center-ai`, so an agent or a person who needs AI capabilities in an SDK
  application installs it; no other SDK file does. `npm run direction:check`, part of
  `npm run check`, enforces this with an allowlist of those files and their exact counts.

- The Python package takes its schemas from `command-center-sdk/contracts/` and depends on no npm
  package at run time. The npm packages depend on nothing of it. It never depends on a library built
  for one domain or on the platform's SDK ([SDK ADR 021](./adr/adr-sdk-021-python-package-for-backend-contracts.md)).

## Boundary rules

- Consumers import declared package exports only.
- A package's modules may import its sibling modules through package-local relative paths.
- Package source must not import application aliases or traverse outside the package.
- React and React DOM remain peer dependencies.
- Public exports, declarations, styles, schemas, fixtures, examples, and skills change together.

## Backend boundary

The schema manifest describes only SDK-owned wire contracts. Backends remain authoritative for
authorization, filtering, pagination, validation, storage, and transport policy. A contract change
requires aligned TypeScript, runtime parsing, Python models, schema, fixture, and compatibility
coverage.

The chat's backend contract is the platform's: the routes and payloads it calls are listed in its
documentation and named in each release's compatibility axes. The platform remains the owner of
authorization, session ownership, and which Agents an Environment exposes.
