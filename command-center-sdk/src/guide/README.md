# Guided tutorials

The guide module lets an application teach itself: a tutorial of steps, each with a walkthrough
that highlights the application's own elements one at a time, a panel beside the highlight, an
optional question whose answers lead to different walkthroughs, and the step's progress kept by the
application's own backend (SDK ADR 020).

It is the engine Command Center's guided onboarding runs on, published so every application uses
the same one. An application in a Command Center iframe runs its own guide: the host cannot see or
highlight anything inside the iframe, and the platform keeps no progress of an application's
tutorial.

## Entry points

- `/guide` (framework-neutral, DOM only where it reads the page):
  - definitions: `GuideText`, `GuideTarget`, `GuideElement`, `GuidePath`, `GuideQuestion`,
    `GuideAnswer`, `TutorialDefinition`, `TutorialStepDefinition`, `TutorialStepCopy`,
    `TutorialIntroduction`, `createTutorialPathResolver`, `findTutorialStep`,
    `activeGuideQuestion`, `listTutorialPaths`;
  - the engine: `guideAnchorAttribute` (`data-onboarding-anchor`), `guideUiAttribute`,
    `guideBranchAttribute`, `findGuideAnchors`, `resolveGuideElement`, `guideStartIndex`,
    `classifyGuideClick`, `guideStepWords`;
  - placement: `placeGuidePanel`, `unionGuideRect`, `guidePanelWidth`, `guidePhoneWidth`;
  - state: `createTutorialGuideState` (a zustand-compatible state creator),
    `createTutorialGuideStore` (the same state without zustand), `TutorialGuideState`;
  - status: `resolveTutorialStepStatus`, `tutorialStepLabel`, `isPendingTutorialStep`,
    `currentTutorialStep`, `tutorialProgressCount`;
  - progress: `createTutorialProgressClient`, `parseTutorialProgress`, `parseTutorialStepAction`,
    and the contracts `command-center.tutorial_progress@v1` and
    `command-center.tutorial_step_action@v1`;
  - checks for the application's tests: `findDeclaredGuideAnchors`, `listGuidePathAnchors`,
    `listGuideTexts`, `countGuideSentences`, `tutorialWordingProblems`.
- `/guide/react`: `GuideLayer`, `GuideStepList`, `TutorialStepView`, `TutorialStepCard`,
  `TutorialStatusMark`, `useTutorialGuide`.

## Dependencies

React and React DOM (peer) and `lucide-react` for `/guide/react`; nothing for `/guide`. The step
view uses `/controls` (`Button`, `Badge`) and `/localization/react` for the SDK's own words. No
router, store library, translation library or backend client.

## Behavior

- Anchors are `data-onboarding-anchor="<kebab-case name>"` on the application's real components.
  A path names only anchors the application declares.
- A guide starts where the person already is (`guideStartIndex`). A click on the highlighted
  element goes on; a click elsewhere pauses it; Escape or the close control ends it; a click in an
  SDK picker's popup or on the guide's own controls changes nothing.
- An element chosen in a list of steps that is not on the page opens its `route` through the
  application's `navigate`, once.
- A path's end reports the step finished (`finished`); the application marks it done when the path
  says `marksDoneAtEnd`.
- The step view asks its question until the step is done. A new answer is sent with the action
  `answer`; the answer already given is not sent again.
- Words: the application's keys go through its `translate`; the SDK's own words (Next, Hide steps,
  Take me there, the statuses) are SDK message keys with English defaults.
- Per person, this browser remembers a minimized card and a hidden list of steps under the
  application's `storageKeyPrefix`.

## Maintenance constraints

- Command Center's onboarding runs on this module: its behavior is part of the module's contract.
  A change here is checked against Command Center's onboarding tests before release.
- The progress contracts are released schemas: add only optional fields with fixtures; a breaking
  change is a new contract version.
- The SDK knows no backend path. The application names its base path and sends the requests.
- `/guide` imports no React.
