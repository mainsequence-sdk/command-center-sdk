import { useEffect, useId, useState } from "react";

import { Check, ChevronDown } from "lucide-react";

import { useSdkTranslation } from "../../localization/react.js";
import { guideAnchorAttribute, guideBranchAttribute, guideStepWords } from "../engine.js";
import type { TutorialGuideStore } from "../store.js";
import type { GuidePath } from "../types.js";
import { useTutorialGuide, type TranslateGuideText } from "./use-tutorial-guide.js";

function joinClassNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

/** The instruction of every element of the path, in the words of the branch it is in on the page. */
function listStepNoteKeys(path: GuidePath) {
  return path.elements.map((element) => guideStepWords(document, element).noteKey);
}

/** The list's words, following the page, as when an option is chosen in a form. */
function useGuideStepNoteKeys(path: GuidePath) {
  const [noteKeys, setNoteKeys] = useState(() => listStepNoteKeys(path));

  useEffect(() => {
    function update() {
      const next = listStepNoteKeys(path);
      setNoteKeys((current) => (current.join() === next.join() ? current : next));
    }

    update();

    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [guideAnchorAttribute, guideBranchAttribute],
    });

    return () => observer.disconnect();
  }, [path]);

  return noteKeys;
}

export interface GuideStepListProps {
  store: TutorialGuideStore;
  path: GuidePath;
  /** The element the guide waits on; null lists the steps plainly (no guide for this step yet). */
  currentIndex: number | null;
  onSelect: (index: number) => void;
  translate: TranslateGuideText;
}

/**
 * Every step of a guide's path under "Hide steps" / "Show all steps", in the guide panel and in
 * the step card. Whether it shows is the person's choice, remembered in the store. With a
 * `currentIndex`, the steps before it carry a check, it is emphasized and the later ones are
 * muted; without one the steps are listed plainly. A click on a step calls `onSelect` with its
 * index.
 */
export function GuideStepList({ store, path, currentIndex, onSelect, translate }: GuideStepListProps) {
  const { t } = useSdkTranslation();
  const stepsOpen = useTutorialGuide(store, (state) => state.stepsOpen);
  const toggleSteps = useTutorialGuide(store, (state) => state.toggleSteps);
  const noteKeys = useGuideStepNoteKeys(path);
  const listId = useId();

  return (
    <>
      <button
        type="button"
        className="cc-guide-steps-toggle"
        aria-expanded={stepsOpen}
        aria-controls={listId}
        data-onboarding-steps-toggle
        onClick={toggleSteps}
      >
        <ChevronDown
          aria-hidden="true"
          className={joinClassNames("cc-guide-steps-toggle__icon", !stepsOpen && "cc-guide-steps-toggle__icon--closed")}
        />
        {t(stepsOpen ? "guideHideSteps" : "guideShowSteps")}
      </button>
      {stepsOpen ? (
        // Scrolls within its panel or card, as on a phone where the guide panel docks to the bottom.
        <ol id={listId} className="cc-guide-steps" data-onboarding-steps>
          {noteKeys.map((noteKey, stepIndex) => {
            const state =
              currentIndex === null
                ? "plain"
                : stepIndex < currentIndex
                  ? "done"
                  : stepIndex === currentIndex
                    ? "current"
                    : "later";

            return (
              <li key={stepIndex}>
                <button
                  type="button"
                  className={joinClassNames("cc-guide-steps__step", `cc-guide-steps__step--${state}`)}
                  aria-current={state === "current" ? "step" : undefined}
                  data-onboarding-guide-step={state}
                  onClick={() => onSelect(stepIndex)}
                >
                  <span aria-hidden="true" className="cc-guide-steps__number">
                    {state === "done" ? (
                      <Check className="cc-guide-steps__check" />
                    ) : (
                      <span className="cc-guide-steps__index">{stepIndex + 1}</span>
                    )}
                  </span>
                  <span className="cc-guide-steps__text">{translate(noteKey)}</span>
                  {state === "done" ? <span className="cc-guide-visually-hidden">{t("tutorialStatusDone")}</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
    </>
  );
}
