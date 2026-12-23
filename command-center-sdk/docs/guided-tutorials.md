---
title: Guided tutorials
description: Teach your application inside itself with step tutorials, walkthroughs over your own components, and progress kept by your own backend.
---

# Guided tutorials

Use the guide module when your application should teach a person how to use it: a tutorial is a
short list of steps, each step says why it matters, and **Take me there** highlights your real
components one at a time until the step is done.

The guide runs inside your application. In Command Center your application is a static site in an
iframe: the host cannot see or highlight anything inside it, and the platform keeps no progress of
your tutorial. Your application defines its tutorials in its own code and keeps their progress in
its own backend.

| Concern | Owner |
| --- | --- |
| Highlight, panel, list of steps, step card, statuses, the SDK's own words | SDK (`/guide`, `/guide/react`) |
| Tutorials, steps, paths, questions, words, translations | Your application |
| Anchors on your components | Your application |
| Whether a step is done from your data (a live reading) | Your application |
| Who may complete an organization step | Your application and its backend |
| Storing progress | Your application's backend, implementing `command-center.tutorial_progress@v1` |

## 1. Declare anchors on your components

```tsx
<div data-onboarding-anchor="tables-list">
  <ResourceListPage {...tablesListProps} />
</div>
```

Anchor names are kebab-case words. A path may only name anchors your source declares; check it in a
test with `findDeclaredGuideAnchors` and `listGuidePathAnchors`.

## 2. Define a tutorial

```ts
import type { TutorialDefinition } from "@dev-mainsequence/command-center-sdk/guide";

const text = (name: string) => ({
  noteKey: `tutorial.guide.notes.${name}`,
  explanationKey: `tutorial.guide.explanations.${name}`,
});

export const tutorials: TutorialDefinition[] = [
  {
    key: "getting_started",
    titleKey: "tutorial.title",
    steps: [
      {
        key: "explore_tables",
        scope: "user",
        copy: {
          titleKey: "tutorial.steps.explore_tables.title",
          valueKey: "tutorial.steps.explore_tables.value",
          unlockKeys: ["tutorial.steps.explore_tables.unlocks.search", "tutorial.steps.explore_tables.unlocks.trace"],
        },
        path: {
          elements: [
            { anchors: ["tables-list"], ...text("tablesList") },
            { anchors: ["table-detail"], ...text("tableDetail"), next: true },
          ],
          marksDoneAtEnd: true,
        },
      },
    ],
  },
];
```

Each explanation key is read as `<key>.title` and `<key>.body`. Keep a step's value to two
sentences, two or three unlocks, explanation titles to 40 characters and bodies to one to three
sentences; `tutorialWordingProblems` checks a catalog in a test.

An element can declare `fallback`, `reveal`, `allowWithin`, `next`, `onEveryPage`, `route` and
`branches`; see the types' documentation. A step can ask a `question`: each answer has its own
path, and the step asks until it is done.

## 3. Create the guide's store and mount the layer

```tsx
import { create } from "zustand";
import { createTutorialGuideState, createTutorialPathResolver } from "@dev-mainsequence/command-center-sdk/guide";
import { GuideLayer } from "@dev-mainsequence/command-center-sdk/guide/react";

const resolvePath = createTutorialPathResolver(tutorials);
export const useTutorialStore = create(createTutorialGuideState({ resolvePath, storageKeyPrefix: "my-app.tutorial" }));

export function TutorialGuide({ userUid }: { userUid: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return <GuideLayer store={useTutorialStore} resolvePath={resolvePath} translate={t} navigate={navigate} userUid={userUid} />;
}
```

Without zustand, `createTutorialGuideStore` returns the same state with `getState`, `setState` and
`subscribe`. Mount `GuideLayer` once, inside your router. `navigate` is called once, when a step
chosen in a list is not on the page and has a `route`.

## 4. Keep progress in your backend

Your backend serves two routes under a base path of its choice and identifies the person itself:

```http
GET  <basePath>/
POST <basePath>/steps/<step key>/
     {"action": "mark_done" | "redo" | "turn_off" | "turn_on" | "answer",
      "scope": "organization" | "user", "answer": "<only with answer>"}
```

Both answer with `command-center.tutorial_progress@v1`:

```json
{
  "steps": [
    {"key": "explore_tables", "scope": "user", "completed_at": "2026-12-22T10:00:00Z",
     "completed_how": "marked", "answer": null, "turned_off": false}
  ]
}
```

List only the steps with a record: the Organization's for organization steps and the caller's own
for user steps. `turned_off` is always the caller's own. `redo` clears the completion and the
answer. Validate requests against `command-center.tutorial_step_action@v1`. The schemas and
fixtures are in the [contract bundle](./backend-contracts.md).

In the browser, send through the transport your application already uses:

```ts
import { createTutorialProgressClient } from "@dev-mainsequence/command-center-sdk/guide";

const progress = createTutorialProgressClient({
  basePath: "/tutorial-progress",
  send: (path, init) => embedClient.fetchFastApi({ resourceReleaseUid, path }, init),
});
```

On a local Vite page, pass ``(path, init) => fetch(`/api${path}`, init)`` instead.

## 5. Show the steps

Combine each step's record with your live reading, then render `TutorialStepCard` or
`TutorialStepView`:

```tsx
const status = resolveTutorialStepStatus(record, liveStatus(step.key));

<TutorialStepCard
  store={useTutorialStore}
  resolvePath={resolvePath}
  translate={t}
  steps={tutorial.steps}
  step={{ key: step.key, status, turnedOff: record?.turned_off ?? false, answer: record?.answer ?? null }}
  tutorialTitleKey={tutorial.titleKey}
  copy={step.copy}
  question={step.question}
  pending={pending}
  failure={failure}
  onAction={(stepKey, action, answer) => act(stepKey, { action, scope: step.scope, ...(answer ? { answer } : {}) })}
  onShowStep={showStep}
  onMinimize={minimize}
/>
```

When the guide reports a step finished (`finished` in the store), send `mark_done` if its path
`marksDoneAtEnd`, read the progress again otherwise, then call `clearFinished`.

## Loading, errors and unavailable states

- Until the progress is read, show no step card; a failed read shows your application's error
  state, not an empty tutorial.
- A failed action raises `TutorialProgressRequestError` with its status: show its message on the
  step (`failure`).
- A body that breaks the contract raises `TutorialProgressContractError`.
- Outside a trusted host, where your backend cannot identify the person, offer no tutorial.
