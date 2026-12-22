import type { ComponentType, ReactNode } from "react";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleMinus,
  Clock,
  Minus,
} from "lucide-react";

import { Badge, Button, type BadgeVariant } from "../../controls/index.js";
import type { SdkMessageKey } from "../../localization/index.js";
import { useSdkTranslation } from "../../localization/react.js";
import { activeGuideQuestion } from "../definitions.js";
import { tutorialStepLabel } from "../status.js";
import type { TutorialGuidePathResolver, TutorialGuideStore } from "../store.js";
import type {
  GuidePath,
  GuideQuestion,
  TutorialIntroduction,
  TutorialStepAction,
  TutorialStepCopy,
  TutorialStepLabel,
  TutorialStepState,
} from "../types.js";
import { GuideStepList } from "./GuideStepList.js";
import { useTutorialGuide, type TranslateGuideText } from "./use-tutorial-guide.js";

function joinClassNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

const labelVariants: Record<TutorialStepLabel, BadgeVariant> = {
  todo: "neutral",
  in_progress: "primary",
  failed: "danger",
  done: "success",
  turned_off: "secondary",
  waiting_for_sign_in: "warning",
};

/** The SDK's words for each label of a step. */
export const tutorialStepLabelMessages: Record<TutorialStepLabel, SdkMessageKey> = {
  todo: "tutorialStatusTodo",
  in_progress: "tutorialStatusInProgress",
  failed: "tutorialStatusFailed",
  done: "tutorialStatusDone",
  turned_off: "tutorialStatusTurnedOff",
  waiting_for_sign_in: "tutorialStatusWaitingForSignIn",
};

const statusMarks: Record<TutorialStepLabel, ComponentType<{ className?: string }>> = {
  todo: Circle,
  in_progress: CircleDot,
  failed: CircleAlert,
  done: CircleCheck,
  turned_off: CircleMinus,
  waiting_for_sign_in: Clock,
};

/** A step's status as a small mark, a check once it is done, as in a list of steps. */
export function TutorialStatusMark({ label, text }: { label: TutorialStepLabel; text: string }) {
  const Icon = statusMarks[label];

  return (
    <span role="img" aria-label={text} title={text} className="cc-tutorial-status-mark">
      <Icon className={`cc-tutorial-status-mark__icon cc-tutorial-status-mark__icon--${label}`} />
    </span>
  );
}

export interface TutorialStepViewProps {
  store: TutorialGuideStore;
  /** The same resolver the store was created with. */
  resolvePath: TutorialGuidePathResolver;
  /** The application's own words for the step's keys. */
  translate: TranslateGuideText;
  /** The tutorial's steps the person sees, in order: the step's place among them is "Step N of M". */
  steps: readonly { key: string }[];
  step: TutorialStepState;
  /** The tutorial's title, named in the header. */
  tutorialTitleKey: string;
  copy: TutorialStepCopy;
  /** Said above the tutorial's first step, when the tutorial opens a new stage. */
  introduction?: TutorialIntroduction;
  /** The tutorial's stage, from 1, named above its introduction ("Stage 2 · MetaTables"). */
  stageNumber?: number;
  /** The step's question, asked until it is done. */
  question?: GuideQuestion | null;
  /** Whether the person can be led along a path, as through pages they can open. Every path when absent. */
  canFollow?: (path: GuidePath) => boolean;
  /**
   * Where the step is done when it is not done here: the header says so in the primary color, and
   * the step offers no guide and no question.
   */
  elsewhere?: string;
  /** The step and action in flight, while one is. */
  pending: { stepKey: string; action: TutorialStepAction } | null;
  /** The failed action's message, shown on its step. */
  failure: { stepKey: string; message: string } | null;
  /** A step's action; `answer` comes with the action `answer`. */
  onAction: (stepKey: string, action: TutorialStepAction, answer?: string) => void;
  /** Buttons at the end of the header, as the card's arrows and minimize. */
  controls?: ReactNode;
  /** More `data-*` attributes on the step's root, for the application's own tests and styles. */
  attributes?: Record<`data-${string}`, string | undefined>;
}

/**
 * One tutorial step: its tutorial and "Step N of M", its title, its value (the problem it solves
 * and what the application does for the person), what it unlocks, a note on who does it when
 * needed, its question with an answer per guide while it asks one, the steps of its guide, status
 * and the buttons for its state. A step card and a page of every step show it.
 */
export function TutorialStepView({
  store,
  resolvePath,
  translate,
  steps,
  step,
  tutorialTitleKey,
  copy,
  introduction,
  stageNumber,
  question: stepQuestion,
  canFollow,
  elsewhere,
  pending,
  failure,
  onAction,
  controls,
  attributes,
}: TutorialStepViewProps) {
  const { t } = useSdkTranslation();
  const guide = useTutorialGuide(store, (state) => state.guide);
  const waitingForSignIn = useTutorialGuide(store, (state) => state.waitingForSignIn.includes(step.key));
  const start = useTutorialGuide(store, (state) => state.start);
  const resume = useTutorialGuide(store, (state) => state.resume);
  const startAt = useTutorialGuide(store, (state) => state.startAt);
  const here = elsewhere === undefined;
  // A step the person cannot be led through offers no guide.
  const followable = (candidate: GuidePath | null) =>
    candidate && (canFollow?.(candidate) ?? true) ? candidate : null;
  // Until it is done, a step may ask a question: each answer has its own guide.
  const question = here && !step.turnedOff ? activeGuideQuestion(stepQuestion, step.status) : null;
  const answers = question
    ? Object.entries(question.answers).filter(([, answer]) => followable(answer.path))
    : [];
  // The answer given: the one this step's guide follows, else the recorded one.
  const answer = question
    ? ((guide?.stepKey === step.key ? guide.answer : undefined) ?? step.answer ?? undefined)
    : undefined;
  // In progress, what the answer led to is under way: the step's own path is the guide.
  const pathAnswer = (key: string | undefined) => (question && step.status !== "in_progress" ? key : undefined);
  const path = here ? followable(resolvePath(step.key, pathAnswer(answer))) : null;
  const index = steps.findIndex((candidate) => candidate.key === step.key);
  const shownIntroduction = index === 0 ? introduction : undefined;
  const label = tutorialStepLabel(step, { waitingForSignIn });
  const paused = guide?.stepKey === step.key && guide.status === "paused";
  const busy = pending?.stepKey === step.key;
  const failed = failure?.stepKey === step.key ? failure.message : null;

  function actionButton(action: TutorialStepAction, labelKey: SdkMessageKey, variant: "outline" | "ghost") {
    return (
      <Button
        type="button"
        size="small"
        variant={variant}
        disabled={busy && pending?.action !== action}
        pending={busy && pending?.action === action}
        onClick={() => onAction(step.key, action)}
      >
        {t(labelKey)}
      </Button>
    );
  }

  function guideButton(labelKey: SdkMessageKey) {
    return (
      <Button
        type="button"
        size="small"
        variant="primary"
        disabled={busy}
        onClick={() => (paused ? resume() : start(step.key, pathAnswer(answer)))}
      >
        {t(paused ? "tutorialContinue" : labelKey)}
      </Button>
    );
  }

  function pick(key: string) {
    if (paused && answer === key) {
      resume();
      return;
    }

    // A new answer is recorded. The one already given is not sent again: that would start over
    // what it set going.
    if (key !== step.answer) {
      onAction(step.key, "answer", key);
    }

    start(step.key, key === step.answer ? pathAnswer(key) : key);
  }

  return (
    <div
      {...attributes}
      className="cc-tutorial-step"
      data-onboarding-step={step.key}
      data-onboarding-step-label={label}
    >
      <div className={joinClassNames("cc-tutorial-step__header", !here && "cc-tutorial-step__header--elsewhere")}>
        <div
          className={joinClassNames("cc-tutorial-step__heading", !here && "cc-tutorial-step__heading--elsewhere")}
        >
          {`${translate(tutorialTitleKey)} · ${t("tutorialStepOf", { current: index + 1, total: steps.length })}`}
          {here ? null : <span data-onboarding-step-elsewhere>{` · ${elsewhere}`}</span>}
        </div>
        {controls}
      </div>

      <div className="cc-tutorial-step__body">
        {shownIntroduction ? (
          <section className="cc-tutorial-step__introduction" data-onboarding-tutorial-introduction>
            <h4 className="cc-tutorial-step__stage">
              {stageNumber === undefined
                ? translate(tutorialTitleKey)
                : t("tutorialStage", { number: stageNumber, tutorial: translate(tutorialTitleKey) })}
            </h4>
            <p className="cc-tutorial-step__text">{translate(shownIntroduction.textKey)}</p>
            <ul className="cc-tutorial-step__points">
              {shownIntroduction.pointKeys.map((key) => (
                <li key={key} className="cc-tutorial-step__point">
                  <Check aria-hidden="true" className="cc-tutorial-step__point-icon cc-tutorial-step__point-icon--stage" />
                  <span>{translate(key)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="cc-tutorial-step__title-row">
          <div className="cc-tutorial-step__title">{translate(copy.titleKey)}</div>
          <Badge className="cc-tutorial-step__badge" variant={labelVariants[label]}>
            {t(tutorialStepLabelMessages[label])}
          </Badge>
        </div>
        {/*
          Why the person does the step comes first, under their own question: the problem it
          solves, then what it unlocks.
        */}
        <section className="cc-tutorial-step__why" data-onboarding-step-why>
          <h4 className="cc-tutorial-step__why-title">{t("tutorialWhy")}</h4>
          <p className="cc-tutorial-step__text" data-onboarding-step-value>
            {translate(copy.valueKey)}
          </p>
          <ul className="cc-tutorial-step__points" data-onboarding-step-unlocks>
            {copy.unlockKeys.map((key) => (
              <li key={key} className="cc-tutorial-step__point">
                <Check aria-hidden="true" className="cc-tutorial-step__point-icon" />
                <span>{translate(key)}</span>
              </li>
            ))}
          </ul>
        </section>
        {copy.noteKey ? (
          <p className="cc-tutorial-step__note" data-onboarding-step-note>
            {translate(copy.noteKey)}
          </p>
        ) : null}

        {answers.length > 0 ? (
          <section className="cc-tutorial-step__question" data-onboarding-question>
            <p className="cc-tutorial-step__question-text">{translate(question!.questionKey)}</p>
            <div className="cc-tutorial-step__answers">
              {answers.map(([key, choice]) => (
                <Button
                  key={key}
                  type="button"
                  size="small"
                  variant={answer === key ? "primary" : "outline"}
                  aria-pressed={answer === key}
                  disabled={busy}
                  data-onboarding-answer={key}
                  onClick={() => pick(key)}
                >
                  {translate(choice.labelKey)}
                </Button>
              ))}
            </div>
          </section>
        ) : null}

        {/* A turned-off step offers no guide, as its buttons do not; a question, until it is answered. */}
        {path && !step.turnedOff && (!question || answer) ? (
          <GuideStepList
            store={store}
            path={path}
            // Marked as in the guide panel while this step's guide runs or is paused.
            currentIndex={guide?.stepKey === step.key ? guide.index : null}
            onSelect={(stepIndex) => startAt(step.key, stepIndex, pathAnswer(answer))}
            translate={translate}
          />
        ) : null}

        {paused ? (
          <div className="cc-tutorial-step__paused" data-onboarding-guide-paused>
            {t("tutorialGuidePaused")}
          </div>
        ) : null}

        <div className="cc-tutorial-step__actions">
          {step.turnedOff ? (
            actionButton("turn_on", "tutorialTurnOn", "outline")
          ) : step.status === "done" ? (
            <>
              {path ? guideButton("tutorialShowMeAgain") : null}
              {actionButton("redo", "tutorialRedo", "outline")}
            </>
          ) : (
            <>
              {/* Until a question is answered, its answers start its guides. */}
              {path && (!question || answer) ? guideButton("tutorialTakeMeThere") : null}
              {actionButton("mark_done", "tutorialMarkDone", "outline")}
              {actionButton("turn_off", "tutorialTurnOff", "ghost")}
            </>
          )}
        </div>

        {failed ? <div className="cc-tutorial-step__failure">{failed}</div> : null}
      </div>
    </div>
  );
}

export interface TutorialStepCardProps extends Omit<TutorialStepViewProps, "controls"> {
  /** Pages to another step with the arrows. */
  onShowStep: (stepKey: string) => void;
  onMinimize: () => void;
}

/** A tutorial step with arrows that page through the other steps one at a time, and minimize. */
export function TutorialStepCard({ onShowStep, onMinimize, ...props }: TutorialStepCardProps) {
  const { t } = useSdkTranslation();
  const { steps, step } = props;
  const index = steps.findIndex((candidate) => candidate.key === step.key);
  const previous = index > 0 ? steps[index - 1] : undefined;
  const next = index >= 0 && index < steps.length - 1 ? steps[index + 1] : undefined;

  return (
    <TutorialStepView
      {...props}
      controls={
        <>
          <Button
            type="button"
            variant="ghost"
            size="small"
            iconOnly
            aria-label={t("tutorialPreviousStep")}
            title={t("tutorialPreviousStep")}
            disabled={!previous}
            onClick={() => previous && onShowStep(previous.key)}
          >
            <ChevronLeft className="cc-tutorial-step__control-icon" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="small"
            iconOnly
            aria-label={t("tutorialNextStep")}
            title={t("tutorialNextStep")}
            disabled={!next}
            onClick={() => next && onShowStep(next.key)}
          >
            <ChevronRight className="cc-tutorial-step__control-icon" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="small"
            iconOnly
            aria-label={t("tutorialMinimize")}
            title={t("tutorialMinimize")}
            onClick={onMinimize}
          >
            <Minus className="cc-tutorial-step__control-icon" />
          </Button>
        </>
      }
    />
  );
}
