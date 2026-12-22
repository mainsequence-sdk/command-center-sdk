---
title: Public API map
description: Choose the supported package entrypoint for each SDK capability.
---

# Public API map

The package export map is the compatibility boundary. Import from the narrowest documented
subpath; do not import repository source files or generated `dist` paths.

## Install and runtime requirements

```bash
npm install @dev-mainsequence/command-center-sdk react react-dom
```

The package is ESM and ships TypeScript declarations. React and React DOM are peer dependencies in
the supported range declared by the installed package (`>=18 <20` in version 0.5). Keep one React
runtime in the consuming application.

For browser UI, load theme variables before component styles once near the application entrypoint:

```ts
import "@dev-mainsequence/command-center-sdk/theme/styles.css";
import "@dev-mainsequence/command-center-sdk/styles.css";
```

JavaScript imports do not inject global CSS. Optional skins and utilities are separate so unused
framework integrations do not affect the application.

## Entry points by concept

| Import | Runtime | Use it for |
| --- | --- | --- |
| Package root | Framework-neutral | Compatibility re-export of the resource API; prefer `/resource` in new code |
| `/resource` | Framework-neutral | Definitions, adapters, discovery parsing, pagination, activation, and bulk-action helpers |
| `/resource/react` | React | Loaded-page and explicit/all-matching selection hooks |
| `/views` | React + DOM | Resource lists, details, pickers, tables, cards, summaries, pagination, and action UI |
| `/navigation` | React + DOM | Navigation definitions, depth-one panel shell, depth-two rail + panel shell, responsive drawers/triggers, and the host-side immersive bar and navigation drawer |
| `/navigation/testing` | Browser automation adapter | Embedded shell startup, navigation-depth, and no-child-topbar conformance |
| `/layout` | React + DOM | Page, header, stack, card, responsive card-grid primitives, and the viewport seam |
| `/layout/testing` | Browser automation adapter | Real-browser geometry verification and conformance reports |
| `/feedback` | React + DOM | Activity indicators, ordered progress stages, and application status screens |
| `/controls` | React + DOM | Buttons, badges, labels, labelled fields, inputs, and textareas that share the SDK control contract |
| `/theme` | Framework-neutral; one DOM helper | Presets, tokens, CSS-variable generation/application, density, surfaces, breakpoints, and chart palettes |
| `/theme/presets` | Framework-neutral | Individual built-in preset objects |
| `/theme/data-viz` | Framework-neutral | Data-visualization palette types and resolvers |
| `/embed` | Browser | Static-site message contracts, host/client lifecycle, delegated HTTP access, native FastAPI WebSockets, and platform requests sent through the host |
| `/embed/react` | React + DOM | Managed `StaticSiteIframe` host component with live locale updates |
| `/localization` | Framework-neutral | Locale normalization/fallback, typed message keys and English defaults |
| `/localization/react` | React | `CommandCenterLocalizationProvider` and `useSdkTranslation` for SDK-owned messages |
| `/guide` | Framework-neutral; DOM where it reads the page | Tutorial definitions, the walkthrough engine, panel placement, the guide's state creator and store, step status, the tutorial progress client and contract parsers, and checks for tests |
| `/guide/react` | React + DOM | `GuideLayer`, `GuideStepList`, `TutorialStepView`, `TutorialStepCard`, `TutorialStatusMark` and `useTutorialGuide` |
| `/vite` | Node, in a Vite dev server | `platformRequestProxy()`: a top-level local page's platform requests, sent with the developer's token during local development. `localAgentProxy()`: a chat's routes to an Agent run with `ms-tau` in local mode on this machine |
| `/contracts` | Framework-neutral | Ordered migration helper for versioned SDK payloads |
| `/contracts/manifest.json` | JSON | Canonical backend contract catalog |
| `/contracts/schemas/*` | JSON Schema | Versioned language-neutral contract schemas |
| `/contracts/fixtures/valid/*` | JSON | Positive conformance examples |
| `/contracts/fixtures/invalid/*` | JSON | Targeted rejection examples |

## Resource API

Import definitions and adapters from `/resource`:

```ts
import {
  createHttpResourceAdapter,
  createResourcePaginationModel,
  defineResourceApplication,
  parseResourceDiscovery,
  resolveResourceDetailTabs,
  type ResourceAdapter,
  type ResourceApplicationDefinition,
  type ResourceDetailTabDefinition,
  type ResourceListRequest,
  type ResourceListResult,
} from "@dev-mainsequence/command-center-sdk/resource";
```

`resolveResourceDetailTabs` turns detail tab definitions and the requested tab ids into the visible
tabs, the active tab and sub-tab, and a `fallback` flag; it is the only place a tab's `isVisible`
and function-valued `disabled` run.

The module has no React dependency. Use it in clients, normalizers, tests, and server-capable code
that does not execute browser APIs.

React selection state is intentionally separate:

```ts
import {
  useResourceBulkSelection,
  useResourceSelection,
} from "@dev-mainsequence/command-center-sdk/resource/react";
```

Resource presentation comes from `/views`:

```ts
import {
  DataTable,
  EntitySummary,
  ResourceDetailShell,
  ResourceListPage,
  ResourcePicker,
  ResourceTransferList,
  type ResourceDetailBreadcrumbLeadContext,
  type ResourceDetailTabLeadContext,
  type ResourceDetailTabsOverflow,
  type ResourceTransferChange,
} from "@dev-mainsequence/command-center-sdk/views";
```

`ResourceDetailShell` also owns its tabs' keyboard model, tab panel, disabled state, leading
visuals (`renderTabLead`), accessible name (`tabsLabel`), and overflow (`tabsOverflow`); there is no
separate tab component. `renderBreadcrumbLead` adds a leading visual to a breadcrumb.
`ResourceTransferList` chooses many items side by side; the application owns what they are and how
a change is saved.

See [Resource applications](./concepts/resource-applications.md) for how the layers compose and
[Resources](./resources.md) for task-level examples.

## Application chrome

Navigation is controlled and router-neutral:

```ts
import {
  ApplicationNavigationPanelShell,
  ApplicationNavigationShell,
  composeNavigationApplications,
  defineNavigationApplication,
  type NavigationIntent,
} from "@dev-mainsequence/command-center-sdk/navigation";
```

Use no navigation shell for one destination, `ApplicationNavigationPanelShell` for one work area
with multiple destinations, and `ApplicationNavigationShell` only for multiple independent work
areas. Complete embedded children use `presentation="auto"`; depth-two shells add
`overlayTrigger="floating"`. They never render child top navigation.

Browser tests assert the selected depth and startup gate through the framework-neutral testing
entrypoint:

```ts
import { assertCommandCenterApplicationShell } from
  "@dev-mainsequence/command-center-sdk/navigation/testing";
```

Layout primitives own standard page geometry:

```ts
import {
  ApplicationCard,
  ApplicationCardGrid,
  ApplicationPage,
  ApplicationPageHeader,
  ApplicationPageStack,
} from "@dev-mainsequence/command-center-sdk/layout";
```

Application-level feedback is a separate controlled surface:

```ts
import {
  ApplicationStatusScreen,
  ProgressStageList,
  type ProgressStageDefinition,
} from "@dev-mainsequence/command-center-sdk/feedback";
```

Actions and labelled fields share one sizing, focus, and theme contract through `cc-control`:

```ts
import {
  Badge,
  Button,
  Field,
  Input,
  Textarea,
  useFieldControlProps,
} from "@dev-mainsequence/command-center-sdk/controls";
```

## Theme API and CSS

Use `/theme` for preset selection and programmatic values:

```ts
import {
  applyThemePresetToRoot,
  getThemeCategoricalPalette,
  resolveCommandCenterThemeById,
} from "@dev-mainsequence/command-center-sdk/theme";
```

Available CSS exports are:

| CSS import | Purpose |
| --- | --- |
| `/theme/styles.css` | Required theme variables and base browser typography |
| `/styles.css` | SDK component styling |
| `/theme/tailwind.css` or `/tailwind.css` | Tailwind v4 variable mapping |
| `/theme/utilities.css` | Optional SDK utility classes |
| `/theme/fonts.css` | Shared font-stack variables |
| `/theme/markdown.css` | Optional `.command-center-markdown` skin |
| `/theme/ag-grid.css` | Optional AG Grid skin |

Do not import every optional file by default. See [Themes](./themes.md) for ordering, persistence,
closed-token rules, and visual verification.

## Embed API

The framework-neutral browser client and host are available from `/embed`:

```ts
import {
  createStaticSiteIframeClient,
  createStaticSiteIframeHost,
  resolveStaticSiteIframeOrigin,
  STATIC_SITE_FAST_API_WEBSOCKET_ACK_PROTOCOL,
  StaticSiteFastApiWebSocketError,
  StaticSitePlatformRequestError,
  type SendStaticSitePlatformRequest,
} from "@dev-mainsequence/command-center-sdk/embed";
```

React hosts normally use the managed component:

```ts
import { StaticSiteIframe } from "@dev-mainsequence/command-center-sdk/embed/react";
```

The surface includes the version-one context handshake, delegated FastAPI HTTP bridge, and the
one-time WebSocket ticket bridge. Hosts inject `resolveFastApiWebSocketTicket`; children call
`createFastApiWebSocket` and receive a native socket, not a raw ticket. The SDK reserves
`mainsequence.ws-bridge.v1` as the non-secret successful-handshake acknowledgement. Hosts also
inject `sendPlatformRequest`, which sends a child's platform requests as the signed-in person for
the paths the host serves; children call `sendPlatformRequest(request)` with a Fetch `Request`,
receive a Fetch `Response`, and never hold a platform credential. See
[Static-site embeds](./static-site-embeds.md) for binding, cancellation, CSP, negotiation, caps,
and lifecycle rules.

## Vite dev server API

A top-level page on a local dev server has no host to send its platform requests. For local
development only, `/vite` gives the dev server a plugin that sends them as the developer, with the
session `command-center-sdk login` saved on the machine, to the backend the project names with
`MAINSEQUENCE_ENDPOINT`. `MAINSEQUENCE_ACCESS_TOKEN` in the dev server's environment wins over the
saved session:

```ts
// vite.config.ts
import { platformRequestProxy } from "@dev-mainsequence/command-center-sdk/vite";

export default { plugins: [platformRequestProxy()] };
```

The page sends to `/__mainsequence__/api/...` only when it runs under `vite serve` without a host; a
deployed site sends through the host. The entry runs in Node and is never imported by browser code.
See [Send platform requests in local development](./static-site-embeds.md#send-platform-requests-in-local-development).

`localAgentProxy()` forwards `/__agent__` to an Agent the developer runs with `ms-tau` in local mode
(`http://127.0.0.1:8787`, or `MAINSEQUENCE_TAU_LOCAL_ORIGIN`), for a chat that talks to it directly.
It forwards only the chat's routes, streams the answer, passes the runtime's session id, and strips
credentials and caller headers. The [Vite README](https://github.com/mainsequence-sdk/command-center-sdk/blob/main/command-center-sdk/src/vite/README.md) lists its rules.

## Backend contract bundle

Non-TypeScript implementations start at the manifest:

```js
import manifest from "@dev-mainsequence/command-center-sdk/contracts/manifest.json" with {
  type: "json",
};
```

The manifest identifies contract roles, stable schema IDs, TypeScript mappings, and indexed valid
and invalid fixtures. Resolve schema paths through the manifest instead of copying a path from a
guide. See [Backend contracts](./backend-contracts.md).

## Public versus internal paths

Supported:

```ts
import { ResourceListPage } from "@dev-mainsequence/command-center-sdk/views";
```

Unsupported:

```ts
// Generated output is not a declared consumer entrypoint.
import { ResourceListPage } from "@dev-mainsequence/command-center-sdk/dist/views/ResourceListPage.js";

// Repository source layout is not a package contract.
import { ResourceListPage } from "../node_modules/@dev-mainsequence/command-center-sdk/src/views/ResourceListPage";
```

If a useful symbol is not reachable through `package.json` exports, it is not public even if its
source file is visible. Use an existing extension seam or propose a narrow SDK export.

## Compatibility rules

Treat the following as stable once released:

- export subpaths and exported identifiers;
- contract, schema, navigation, resource, theme, and protocol IDs;
- serialized field names and version meanings;
- persisted theme IDs and documented persisted values; and
- CSS variable names advertised as the consumer theme contract.

Adding an optional TypeScript prop may be backward-compatible. Removing an export, changing a
serialized meaning, or renaming a stable ID is not. Contract changes also require runtime parsing,
schemas, fixtures, migration or mixed-version behavior, and backend coordination.

For package-source work, follow [Extending and releasing](./extending-and-releasing.md).

## Localize SDK controls

From SDK 0.5.19, wrap SDK controls in `CommandCenterLocalizationProvider` from
`/localization/react`, supplying your effective locale and a `TranslateSdkMessage`
callback from `/localization`. The framework-neutral module imports no React.
See [Localization](./localization.md) for a complete i18next adapter, interpolation,
plural handling, English fallback, and live host-context composition.
