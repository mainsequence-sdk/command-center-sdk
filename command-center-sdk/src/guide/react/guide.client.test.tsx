// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { CommandCenterLocalizationProvider } from "../../localization/react.js";
import { createTutorialPathResolver } from "../definitions.js";
import { createTutorialGuideStore } from "../store.js";
import type { TutorialDefinition, TutorialStepAction, TutorialStepState } from "../types.js";
import { GuideLayer, TutorialStepCard, TutorialStepView } from "./index.js";

const text = (name: string) => ({ noteKey: `notes.${name}`, explanationKey: `explanations.${name}` });

const tutorials: TutorialDefinition[] = [
  {
    key: "metatables",
    titleKey: "tutorials.metatables",
    introduction: { textKey: "introduction.text", pointKeys: ["introduction.shared"] },
    steps: [
      {
        key: "explore_tables",
        scope: "user",
        copy: { titleKey: "steps.explore.title", valueKey: "steps.explore.value", unlockKeys: ["steps.explore.a", "steps.explore.b"] },
        path: {
          elements: [
            { anchors: ["tables-list"], ...text("tables") },
            { anchors: ["table-name"], ...text("tableName"), next: true },
          ],
          marksDoneAtEnd: true,
        },
        question: {
          questionKey: "steps.explore.question",
          answers: {
            own: { labelKey: "answers.own", path: { elements: [{ anchors: ["import"], ...text("import") }] } },
          },
        },
      },
    ],
  },
];
const resolvePath = createTutorialPathResolver(tutorials);
const translate = (key: string, values?: Readonly<Record<string, string | number>>) =>
  values ? `${key} ${JSON.stringify(values)}` : `«${key}»`;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
  document.body.innerHTML = "";
  window.localStorage.clear();
});

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(<CommandCenterLocalizationProvider>{node}</CommandCenterLocalizationProvider>));
}

function newStore() {
  return createTutorialGuideStore({ resolvePath, storageKeyPrefix: "test.tutorial" });
}

const step = (overrides: Partial<TutorialStepState> = {}): TutorialStepState => ({
  key: "explore_tables",
  status: "todo",
  turnedOff: false,
  answer: null,
  ...overrides,
});

describe("GuideLayer", () => {
  it("highlights the element, says the application's words and the SDK's, and goes on when it is clicked", async () => {
    const store = newStore();
    const page = document.createElement("div");
    page.innerHTML = `<button data-onboarding-anchor="tables-list">Tables</button>`;
    document.body.appendChild(page);
    // The table's form opens once the list is clicked.
    page.querySelector("button")!.addEventListener("click", () => {
      page.insertAdjacentHTML("beforeend", `<input data-onboarding-anchor="table-name" />`);
    });

    await render(<GuideLayer store={store} resolvePath={resolvePath} translate={translate} />);
    await act(async () => store.getState().start("explore_tables"));

    const panel = () => document.querySelector<HTMLElement>("[data-onboarding-note]")!;
    expect(panel().dataset.onboardingNote).toBe("tables-list");
    expect(panel().querySelector("[data-onboarding-instruction]")?.textContent).toBe("«notes.tables»");
    expect(panel().textContent).toContain("Step 1 of 2");
    expect(panel().textContent).toContain("Hide steps");

    await act(async () => page.querySelector<HTMLButtonElement>("button")!.click());

    expect(panel().dataset.onboardingNote).toBe("table-name");
    expect(panel().querySelector("[data-onboarding-next]")?.textContent).toBe("Next");

    await act(async () => panel().querySelector<HTMLButtonElement>("[data-onboarding-next]")!.click());

    expect(document.querySelector("[data-onboarding-note]")).toBeNull();
    expect(store.getState().finished).toEqual([{ stepKey: "explore_tables", marksDone: true }]);
  });

  it("opens the page of a step chosen in the list once, through the application's navigate", async () => {
    const navigate = vi.fn();
    const settingsPath = {
      elements: [
        { anchors: ["menu"], ...text("menu") },
        { anchors: ["settings-page"], ...text("settings"), route: "/settings" },
      ],
    };
    const store = createTutorialGuideStore({ resolvePath: () => settingsPath, storageKeyPrefix: "test.tutorial" });

    await render(<GuideLayer store={store} resolvePath={() => settingsPath} translate={translate} navigate={navigate} />);
    await act(async () => store.getState().startAt("any", 1));

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/settings");
  });
});

describe("TutorialStepView", () => {
  it("asks the question until the step is done and sends a new answer", async () => {
    const store = newStore();
    const onAction = vi.fn<(stepKey: string, action: TutorialStepAction, answer?: string) => void>();

    await render(
      <TutorialStepView
        store={store}
        resolvePath={resolvePath}
        translate={translate}
        steps={[{ key: "explore_tables" }]}
        step={step()}
        tutorialTitleKey="tutorials.metatables"
        copy={tutorials[0]!.steps[0]!.copy}
        introduction={tutorials[0]!.introduction}
        stageNumber={2}
        question={tutorials[0]!.steps[0]!.question}
        pending={null}
        failure={null}
        onAction={onAction}
      />,
    );

    const view = container!.querySelector<HTMLElement>("[data-onboarding-step]")!;
    expect(view.dataset.onboardingStepLabel).toBe("todo");
    expect(view.textContent).toContain("«tutorials.metatables» · Step 1 of 1");
    expect(view.querySelector("[data-onboarding-tutorial-introduction] h4")?.textContent).toBe(
      "Stage 2 · «tutorials.metatables»",
    );
    expect(view.querySelector("[data-onboarding-question]")?.textContent).toContain("«steps.explore.question»");
    // Until it is answered, the answers start the guides.
    expect(view.querySelector("[data-onboarding-steps]")).toBeNull();

    await act(async () => view.querySelector<HTMLButtonElement>('[data-onboarding-answer="own"]')!.click());

    expect(onAction).toHaveBeenCalledWith("explore_tables", "answer", "own");
    expect(store.getState().guide).toMatchObject({ stepKey: "explore_tables", answer: "own" });
  });

  it("offers Show me again and Redo once done, and says where a step done elsewhere is done", async () => {
    const store = newStore();

    await render(
      <TutorialStepCard
        store={store}
        resolvePath={resolvePath}
        translate={translate}
        steps={[{ key: "explore_tables" }]}
        step={step({ status: "done" })}
        tutorialTitleKey="tutorials.metatables"
        copy={tutorials[0]!.steps[0]!.copy}
        elsewhere="In the API"
        pending={null}
        failure={null}
        onAction={() => {}}
        onShowStep={() => {}}
        onMinimize={() => {}}
      />,
    );

    const view = container!.querySelector<HTMLElement>("[data-onboarding-step]")!;
    expect(view.querySelector("[data-onboarding-step-elsewhere]")?.textContent).toBe(" · In the API");
    expect(view.querySelector(".cc-tutorial-step__heading--elsewhere")).not.toBeNull();
    // Done elsewhere: no guide, so no Show me again.
    expect([...view.querySelectorAll("button:not([aria-label])")].map((button) => button.textContent)).toEqual(["Redo"]);
    expect(view.querySelector('[aria-label="Minimize"]')).not.toBeNull();
  });
});
