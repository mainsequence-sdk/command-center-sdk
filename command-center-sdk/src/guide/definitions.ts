import type { TutorialGuidePathResolver } from "./store.js";
import type {
  GuidePath,
  GuideQuestion,
  TutorialDefinition,
  TutorialStepDefinition,
  TutorialStepStatus,
} from "./types.js";

/** A step of the tutorials by its key, with its tutorial and its place there. Null for an unknown key. */
export function findTutorialStep(
  tutorials: readonly TutorialDefinition[],
  stepKey: string,
): { tutorial: TutorialDefinition; step: TutorialStepDefinition; index: number } | null {
  for (const tutorial of tutorials) {
    const index = tutorial.steps.findIndex((step) => step.key === stepKey);

    if (index >= 0) {
      return { tutorial, step: tutorial.steps[index]!, index };
    }
  }

  return null;
}

/**
 * The guide of a step of the tutorials: its own path, or with `answer` the path of that answer to
 * its question. Null for a step or an answer without one. Pass it to the guide's store.
 */
export function createTutorialPathResolver(tutorials: readonly TutorialDefinition[]): TutorialGuidePathResolver {
  return (stepKey, answer) => {
    const step = findTutorialStep(tutorials, stepKey)?.step;

    if (!step) {
      return null;
    }

    return answer ? (step.question?.answers[answer]?.path ?? null) : (step.path ?? null);
  };
}

/** The question a step asks until it is done; none once it is done. */
export function activeGuideQuestion(
  question: GuideQuestion | null | undefined,
  status: TutorialStepStatus,
): GuideQuestion | null {
  return question && status !== "done" ? question : null;
}

/** Every path of the tutorials: each step's own, and each answer's. */
export function listTutorialPaths(tutorials: readonly TutorialDefinition[]): GuidePath[] {
  return tutorials.flatMap((tutorial) =>
    tutorial.steps.flatMap((step) => [
      ...(step.path ? [step.path] : []),
      ...Object.values(step.question?.answers ?? {}).map((answer) => answer.path),
    ]),
  );
}
