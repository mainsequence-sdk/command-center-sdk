import type { TutorialStepLabel, TutorialStepStatus } from "./types.js";
import type { TutorialStepRecord } from "./progress.js";

/** What every step helper reads of a step. */
export interface TutorialStepSummary {
  status: TutorialStepStatus;
  turnedOff: boolean;
}

/**
 * A step's status from its progress and the application's live reading of it: done once its
 * progress says so or the live reading does, else the live reading, else to do. The live reading
 * is the application's own, such as "a table exists", read from its own backend.
 */
export function resolveTutorialStepStatus(
  record: Pick<TutorialStepRecord, "completed_at"> | null | undefined,
  live?: TutorialStepStatus | null,
): TutorialStepStatus {
  if (live === "done" || Boolean(record?.completed_at)) {
    return "done";
  }

  return live ?? "todo";
}

/**
 * What the step card says about a step. A step turned off says so whatever its status; a step
 * whose guide ended where the rest happens outside the browser waits until it is read done.
 */
export function tutorialStepLabel(
  step: TutorialStepSummary,
  { waitingForSignIn = false }: { waitingForSignIn?: boolean } = {},
): TutorialStepLabel {
  if (step.turnedOff) {
    return "turned_off";
  }

  if (step.status === "done") {
    return "done";
  }

  return waitingForSignIn ? "waiting_for_sign_in" : step.status;
}

/** A step still to do: neither done nor turned off. */
export function isPendingTutorialStep(step: TutorialStepSummary) {
  return !step.turnedOff && step.status !== "done";
}

/**
 * The step a card opens on: the first pending step in order, or the last step when every step is
 * done or turned off. Null without steps.
 */
export function currentTutorialStep<Step extends TutorialStepSummary>(steps: Step[]): Step | null {
  return steps.find(isPendingTutorialStep) ?? steps.at(-1) ?? null;
}

/** "N of M done", counting only the steps that are not turned off. */
export function tutorialProgressCount(steps: TutorialStepSummary[]) {
  const counted = steps.filter((step) => !step.turnedOff);

  return {
    done: counted.filter((step) => step.status === "done").length,
    total: counted.length,
  };
}
