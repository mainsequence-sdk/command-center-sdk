import type { GuideElement, GuidePath, GuideTarget, GuideText } from "./types.js";

/** The attribute a real component declares to be found by the guide. */
export const guideAnchorAttribute = "data-onboarding-anchor";

/** The attribute on the guide's own controls (its panel, the step card): clicks there are not the person leaving the path. */
export const guideUiAttribute = "data-onboarding-ui";

/** The attribute around a part of the page that has branches, such as the option chosen in a form. */
export const guideBranchAttribute = "data-onboarding-branch";

/**
 * The SDK's pickers list their options in a popup of their own outside the page's anchors: a choice
 * there is filling in the page, never leaving it.
 */
const pickerPopupSelector = "[data-resource-picker-popup]";

/** Anchor names are kebab-case words, so they need no escaping in a selector. */
export function findGuideAnchors(root: ParentNode, names: string[]) {
  return names.flatMap((name) =>
    Array.from(root.querySelectorAll<HTMLElement>(`[${guideAnchorAttribute}="${name}"]`)),
  );
}

export type ResolvedGuideElement =
  | { kind: "target" | "fallback" | "reveal"; anchors: HTMLElement[]; noteKey: string; explanationKey: string }
  /**
   * The element, reached from the list of steps, is not on the page: the nearest earlier step that
   * is shows the way to it. The panel keeps the element's words and adds that step's instruction
   * (`wayNoteKey`) as what to do first.
   */
  | { kind: "way"; anchors: HTMLElement[]; noteKey: string; explanationKey: string; wayNoteKey: string }
  | { kind: "missing"; anchors: []; noteKey: string; explanationKey: string };

/** The words for a target found on the page: those of the branch around it, when it has its own. */
function textOf(target: GuideTarget, anchors: HTMLElement[]): GuideText {
  const branch = anchors[0]?.closest(`[${guideBranchAttribute}]`)?.getAttribute(guideBranchAttribute);
  const words = (branch && target.branches?.[branch]) || target;

  return { noteKey: words.noteKey, explanationKey: words.explanationKey };
}

/** The words of an element in the list of steps: those of the branch it is in on the page, else its own. */
export function guideStepWords(root: ParentNode, element: GuideElement): GuideText {
  return textOf(element, findGuideAnchors(root, element.anchors));
}

/** The nearest of `earlier` whose anchors, or what reveals it, are on the page. */
function resolveWay(root: ParentNode, earlier: GuideElement[]) {
  for (const element of [...earlier].reverse()) {
    const resolved = resolveGuideElement(root, element);

    // A fallback says the path has nothing further on that page: it is no way forward.
    if (resolved.kind === "target" || resolved.kind === "reveal") {
      return resolved;
    }
  }

  return null;
}

/**
 * What the guide highlights for one element of a path right now: its anchors when they are on
 * the page, else its fallback, else what reveals it, else, when `earlier` steps are given (the
 * element was reached from the list of steps), the nearest of them on the page. Missing while none
 * of them is, for example while a menu has not opened yet; the panel then waits without a highlight.
 */
export function resolveGuideElement(
  root: ParentNode,
  element: GuideElement,
  earlier: GuideElement[] = [],
): ResolvedGuideElement {
  const anchors = findGuideAnchors(root, element.anchors);

  if (anchors.length > 0) {
    return { kind: "target", anchors, ...textOf(element, anchors) };
  }

  if (element.fallback) {
    const fallback = findGuideAnchors(root, element.fallback.anchors);

    if (fallback.length > 0) {
      return { kind: "fallback", anchors: fallback, ...textOf(element.fallback, fallback) };
    }
  }

  if (element.reveal) {
    const reveal = findGuideAnchors(root, element.reveal.anchors);

    if (reveal.length > 0) {
      return { kind: "reveal", anchors: reveal, ...textOf(element.reveal, reveal) };
    }
  }

  const way = resolveWay(root, earlier);

  if (way) {
    return {
      kind: "way",
      anchors: way.anchors,
      noteKey: element.noteKey,
      explanationKey: element.explanationKey,
      wayNoteKey: way.noteKey,
    };
  }

  return { kind: "missing", anchors: [], noteKey: element.noteKey, explanationKey: element.explanationKey };
}

/**
 * An element that takes the person somewhere else (a menu, a dialog, a section), as opposed to a
 * part of the screen it is on, which declares the area it is filled in within (`allowWithin`) or
 * goes on with Next.
 */
function leadsElsewhere(element: GuideElement) {
  return !element.allowWithin && !element.next;
}

/**
 * Where a guide starts: at the first element of the path, past every element that leads
 * elsewhere while a later element is already on the page (its anchors, fallback or what reveals
 * it). On a screen the person already reached, the guide starts there and not at the first menu. A
 * later element on every page (`onEveryPage`), or with the same anchors, as the same list again
 * in another environment, is not a screen reached.
 */
export function guideStartIndex(root: ParentNode, path: GuidePath) {
  const onPage = path.elements.map((element) => resolveGuideElement(root, element).kind !== "missing");
  const sameAnchors = (left: GuideElement, right: GuideElement) =>
    left.anchors.length === right.anchors.length && left.anchors.every((name) => right.anchors.includes(name));
  const start = path.elements.findIndex(
    (element, index) =>
      !leadsElsewhere(element) ||
      !path.elements.some(
        (later, laterIndex) =>
          laterIndex > index && onPage[laterIndex] && !later.onEveryPage && !sameAnchors(later, element),
      ),
  );

  return Math.max(start, 0);
}

export type GuideClick =
  /** The highlighted element: the guide goes on to the next one. */
  | "advance"
  /** The fallback: the path has nothing further on this page, and the guide ends. */
  | "finish"
  /**
   * The guide's own controls, an SDK picker's popup, what reveals the element, the way to it, or an
   * area the element allows: nothing changes.
   */
  | "ignore"
  /** Anywhere else: the guide pauses. */
  | "pause";

function containsTarget(elements: HTMLElement[], target: Node) {
  return elements.some((element) => element.contains(target));
}

/**
 * What a click on `target` means for the element of the path the guide waits on; `earlier` as
 * for `resolveGuideElement`.
 */
export function classifyGuideClick(
  root: ParentNode,
  element: GuideElement,
  target: Node,
  earlier: GuideElement[] = [],
): GuideClick {
  const targetElement = target instanceof Element ? target : target.parentElement;

  if (targetElement?.closest(`[${guideUiAttribute}]`) || targetElement?.closest(pickerPopupSelector)) {
    return "ignore";
  }

  const resolved = resolveGuideElement(root, element, earlier);
  const onResolved = containsTarget(resolved.anchors, target);

  // On the way to an element reached from the list, any earlier step on the page is the way: a
  // menu may already show the nearer step when the click on what opens it lands.
  if (
    resolved.kind === "way" &&
    earlier.some((step) => {
      const way = resolveGuideElement(root, step);

      return way.kind !== "fallback" && containsTarget(way.anchors, target);
    })
  ) {
    return "ignore";
  }

  if (onResolved && resolved.kind === "target") {
    // An element to fill in or read goes on with the panel's Next.
    return element.next ? "ignore" : "advance";
  }

  if (onResolved && resolved.kind === "reveal") {
    return "ignore";
  }

  const allowed = findGuideAnchors(root, element.allowWithin ?? []).filter((area) => area.contains(target));
  // An allowed area inside the fallback, as a form inside the page's content: filling it in while
  // its first part is not there yet does not end the guide. A fallback inside the area still does.
  const inAllowedPart = allowed.some((area) =>
    resolved.anchors.some((anchor) => anchor !== area && anchor.contains(area)),
  );

  if (onResolved && !inAllowedPart) {
    return "finish";
  }

  return allowed.length > 0 ? "ignore" : "pause";
}
