import type { GuidePath, GuideTarget, GuideText } from "./types.js";

/**
 * Every element of the paths, with its fallback and what reveals it: what the guide can highlight,
 * and so what the application's catalog must word.
 */
export function listGuideTargets(paths: GuidePath[]): GuideTarget[] {
  return paths.flatMap((path) =>
    path.elements.flatMap((element) =>
      [element, element.fallback, element.reveal].filter((target): target is GuideTarget => Boolean(target)),
    ),
  );
}

/** What the panel can say for every target, in each of its branches too. */
export function listGuideTexts(paths: GuidePath[]): GuideText[] {
  return listGuideTargets(paths).flatMap((target) => [target, ...Object.values(target.branches ?? {})]);
}

/** Every anchor name the paths highlight, click through or allow clicks within. */
export function listGuidePathAnchors(paths: GuidePath[]): string[] {
  const names = paths.flatMap((path) =>
    path.elements.flatMap((element) => [
      ...element.anchors,
      ...(element.fallback?.anchors ?? []),
      ...(element.reveal?.anchors ?? []),
      ...(element.allowWithin ?? []),
    ]),
  );

  return [...new Set(names)];
}

/**
 * The anchor names a source file declares: `data-onboarding-anchor="name"` on an element, or a
 * literal handed to one through a `guideAnchor="name"` or `…OnboardingAnchor="name"` prop or a
 * `guideAnchor: "name"` field. Read the application's own source with it, never the guide's
 * module, so a path cannot declare its own anchors.
 */
export function findDeclaredGuideAnchors(source: string): string[] {
  const pattern =
    /(?:data-onboarding-anchor|[A-Za-z]*[oO]nboardingAnchor|[A-Za-z]*[gG]uideAnchor)\s*[=:]\s*\{?\s*["'`]([a-z0-9-]+)["'`]/gu;

  return [...new Set(Array.from(source.matchAll(pattern), (match) => match[1]!))];
}

/** The sentences of a text, split after `.`, `!` or `?` where an uppercase letter follows. */
export function countGuideSentences(text: string) {
  return text.trim() ? text.trim().split(/(?<=[.!?])\s+(?=\p{Lu})/u).length : 0;
}

/**
 * What breaks the guide's wording rules, in one language: a step's value is at most two
 * sentences and it unlocks two or three things; an explanation's title is at most 40 characters
 * and its body one to three sentences. Empty when nothing does.
 */
export function tutorialWordingProblems({
  steps = {},
  explanations = {},
}: {
  steps?: Record<string, { value: string; unlocks: readonly string[] }>;
  explanations?: Record<string, { title: string; body: string }>;
}): string[] {
  const problems: string[] = [];

  Object.entries(steps).forEach(([key, step]) => {
    if (countGuideSentences(step.value) > 2) {
      problems.push(`${key}: the value has more than two sentences.`);
    }
    if (step.unlocks.length < 2 || step.unlocks.length > 3) {
      problems.push(`${key}: it unlocks ${step.unlocks.length} things, not two or three.`);
    }
  });
  Object.entries(explanations).forEach(([key, explanation]) => {
    const sentences = countGuideSentences(explanation.body);

    if (explanation.title.length > 40) {
      problems.push(`${key}: the explanation's title is longer than 40 characters.`);
    }
    if (sentences < 1 || sentences > 3) {
      problems.push(`${key}: the explanation's body has ${sentences} sentences, not one to three.`);
    }
  });

  return problems;
}
