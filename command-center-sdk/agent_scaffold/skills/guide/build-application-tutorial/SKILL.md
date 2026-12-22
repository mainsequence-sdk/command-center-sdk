---
name: build-application-tutorial
description: "Build or review a guided tutorial a Command Center application runs inside itself with the SDK's /guide and /guide/react: tutorial definitions, anchors on the application's own components, walkthroughs, questions, step cards, the SDK's own words, and progress kept by the application's own backend through command-center.tutorial_progress@v1. Use when adding onboarding or a feature tour to an application, wording a step, adding an anchor, or implementing the progress routes in the application's backend. Do not use to highlight anything in the host or another application, or to store progress on the platform."
---

# Build An Application Tutorial

## Respect The Boundary

The guide runs inside this application. In Command Center the application is a static site in an
iframe: the host cannot see or highlight anything inside it and keeps no progress of its tutorial.
Name only anchors this application declares. Keep progress in this application's own backend. Never
reach for a host element, a host route, or a platform record.

## Define The Tutorial

1. Write `TutorialDefinition` values in the application's code, from
   `@dev-mainsequence/command-center-sdk/guide`. Step keys and answers are lowercase words joined by
   `_`, at most 64 characters, unique in the application.
2. Give each step `copy` keys: a title that is an action, a value of at most two sentences (the
   problem the person has without the step, then what the application does for them), two or
   three unlocks, and an optional note on who does it.
3. Give each path element `anchors` with a `noteKey` (the instruction) and an `explanationKey`
   (`<key>.title` of at most 40 characters and `<key>.body` of one to three sentences about what that
   place is for). Use `fallback`, `reveal`, `allowWithin`, `next`, `onEveryPage`, `route` and
   `branches` only where the screen needs them.
4. Ask a `question` only when the person's situation changes the walkthrough. Each answer has its
   own path; the step asks until it is done.
5. Set `marksDoneAtEnd` on a path that only shows something the application cannot see the person
   look at. Read every other step done from the application's own data (a live reading).

## Declare Anchors

Put `data-onboarding-anchor="<kebab-case name>"` on the real component, or on an element that wraps
an SDK component. Add a test that reads the application's source with `findDeclaredGuideAnchors` and
fails when `listGuidePathAnchors(listTutorialPaths(tutorials))` names an anchor no source declares.
Check the catalog with `tutorialWordingProblems` in every language.

## Mount The Guide

1. Create the state once: `create(createTutorialGuideState({ resolvePath, storageKeyPrefix }))` with
   zustand, or `createTutorialGuideStore(...)` without it. `resolvePath` comes from
   `createTutorialPathResolver(tutorials)`. Use a prefix of this application's own.
2. Mount `GuideLayer` from `/guide/react` once inside the router, with the application's `translate`,
   a `navigate` that opens a route unless it is open, and the signed-in person's public uid.
3. Render steps with `TutorialStepCard` or `TutorialStepView`. Let the SDK's own words come from
   `/localization`; translate them through the application's `CommandCenterLocalizationProvider`.
   Compose any other action with `/controls` (`$compose-command-center-controls`).
4. When `finished` reports a step, send `mark_done` if it `marksDone`, read the progress again
   otherwise, then call `clearFinished`.

## Keep Progress In The Application's Backend

1. Serve `GET <basePath>/` and `POST <basePath>/steps/<step key>/` in the application's own backend.
   Identify the person on the backend (in a hosted FastAPI release, the platform's per-request
   user); never accept an identity from the browser.
2. Store per step: the Organization's record for organization steps and each person's own for user
   steps, with completion time and how (`recorded` or `marked`), the answer and when it was given,
   and each person's own turned-off state.
3. Answer both routes with `command-center.tutorial_progress@v1`, listing only steps with a record.
   Validate requests with `command-center.tutorial_step_action@v1`; `redo` clears the completion and
   the answer. Decide who may act on an organization step in this backend.
4. Validate both against the schemas and fixtures in the installed contract bundle
   (`$implement-command-center-contract`).
5. In the browser, create `createTutorialProgressClient({ basePath, send })`, where `send` is the
   transport the application already uses: `fetchFastApi` for its release inside the host, its local
   `/api` proxy during local development.

## Verify

- Unit tests: anchors declared, wording rules, path resolution, the backend's routes against the
  fixtures.
- In a browser: each walkthrough from its start and from a step chosen in the list, a pause and
  Continue, a question answered and answered again, a step marked done at the end of its path.
