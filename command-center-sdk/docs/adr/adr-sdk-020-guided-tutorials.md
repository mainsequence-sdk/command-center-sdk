# SDK ADR 020: Guided Tutorials Run Inside Each Application

- Status: Accepted
- Date: 2026-12-22
- Accepted: 2026-12-22
- Implementation: SDK 0.5.22
- Owners: Command Center SDK maintainers
- Package: `@dev-mainsequence/command-center-sdk`
- Entry points: `/guide`, `/guide/react`
- Contracts: `command-center.tutorial_progress@v1`, `command-center.tutorial_step_action@v1`
- Related: [Guided tutorials](../guided-tutorials.md), [Backend contracts](../backend-contracts.md),
  [Localization](../localization.md), [Static-site embeds](../static-site-embeds.md)

## Context

Command Center guides a person through setting up the platform: a step card says why a step
matters, and a walkthrough highlights the real components one at a time until the step is done.
That engine was private to the host.

An application that wants to teach itself cannot use the host's guide. In Command Center an
application is a static site in a sandboxed iframe on its own origin: the host cannot read, find
or highlight anything inside it. The platform does not keep an application's data either; an
application that needs storage has its own backend.

## Decision

1. **The guide runs inside the application.** The SDK publishes the engine as `/guide`
   (framework-neutral) and `/guide/react`. The host never highlights inside an application, and an
   application's tutorial names only the application's own anchors.
2. **One engine.** The published module is the host's engine with the same behavior: anchors
   (`data-onboarding-anchor`), fallbacks, what reveals an element, branches, areas to fill in, Next,
   elements on every page, where a guide starts, how a click is read, pause and Continue, the list
   of steps and jumping to a step, opening a step's page once, questions with an answer per
   walkthrough, marking a step done at the end of its walkthrough, and waiting for a step that
   completes outside the browser. The host's onboarding runs on it.
3. **The application owns its tutorials and its words.** Tutorials are `TutorialDefinition`
   values in the application's code. Every key goes through the application's `translate`. The SDK's
   own words, such as Next, Hide steps, Take me there and the statuses, are SDK message keys with
   English defaults, translated by the application's localization provider.
4. **The application owns routing and state.** `navigate` is injected. The state is a
   zustand-compatible state creator (`createTutorialGuideState`) with a store that needs no library
   (`createTutorialGuideStore`). The SDK adds no router, store or translation dependency.
5. **The application's backend owns progress.** The SDK publishes the envelopes as backend
   contracts: `command-center.tutorial_progress@v1`, the steps with a record, and
   `command-center.tutorial_step_action@v1`, one action on one step. The application names the base
   path; `createTutorialProgressClient` sends through the application's transport, such as
   `fetchFastApi`. The backend identifies the person itself, and decides who may act on an
   organization step. The SDK knows no backend path and sends no identity.
6. **Per-viewer preferences stay in the browser.** A minimized card and a hidden list of steps are
   remembered in `localStorage` under the application's own prefix, never as records.

## Consequences

- An application builds a tutorial with the same look and behavior as the host's onboarding, and
  stores progress where it stores everything else.
- The host shows nothing of an application's tutorial: it cannot read its steps or its progress.
- The engine's behavior is a public compatibility surface. A change is checked against the host's
  onboarding and released with the SDK.
- The two contracts are released schemas: additive changes need fixtures; a breaking change is a
  new contract version.

## Not decided here

- Which tutorials an application teaches and in what order.
- Optional anchor props on the SDK's own components; until then an application wraps them in an
  element that carries the anchor.
