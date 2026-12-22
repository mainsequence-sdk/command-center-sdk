/**
 * What the guide panel says about a highlight, by the application's own translation keys. The SDK
 * never holds the words: the application resolves every key through its `translate`.
 */
export interface GuideText {
  /** The short instruction shown in the guide panel beside the highlight. */
  noteKey: string;
  /**
   * What the person finds there: `<key>.title` and `<key>.body` (one to three sentences about what
   * that place is for), shown under the instruction.
   */
  explanationKey: string;
}

/**
 * One thing the guide highlights. Each name is the value of a `data-onboarding-anchor` attribute
 * that a real component of the application declares.
 */
export interface GuideTarget extends GuideText {
  /** Highlighted together; a click on any of them is the click the guide waits for. */
  anchors: string[];
  /**
   * The words of each branch of the path, by the `data-onboarding-branch` around the highlighted
   * element, such as the option chosen in a form. Without a branch, or without words for it, the
   * panel says `noteKey` and `explanationKey`.
   */
  branches?: Record<string, GuideText>;
}

export interface GuideElement extends GuideTarget {
  /**
   * Highlighted in place of `anchors` while none of them is on the page, and clicked in their
   * place, such as a page's content when the button the path leads to is not there.
   */
  fallback?: GuideTarget;
  /**
   * Highlighted while neither `anchors` nor `fallback` is on the page: what shows them, such as a
   * folded group. Clicking it does not pause the guide.
   */
  reveal?: GuideTarget;
  /**
   * On every page, as a header control: where a guide starts never counts it as a later element
   * already reached.
   */
  onEveryPage?: boolean;
  /** Areas where clicks neither complete the element nor pause the guide, such as a form to fill. */
  allowWithin?: string[];
  /**
   * Nothing to click: a field to fill in, or a part of a form to read. The panel's Next goes on,
   * and a click on the element neither completes it nor pauses the guide.
   */
  next?: boolean;
  /**
   * The page the element is on. Chosen in a list of steps while it is not on the page, the guide
   * opens this page through the application's `navigate` and highlights the element there, the one
   * time the guide changes the page. Without it, the guide leads there from the nearest earlier
   * step on the page.
   */
  route?: string;
}

export interface GuidePath {
  elements: GuideElement[];
  /**
   * The step completes outside the browser: once the guide reaches the last element, the step
   * waits for it (`waitingForSignIn`) until the application reads it done.
   */
  completesOutsideBrowser?: boolean;
  /**
   * The step only shows the person something the application cannot see them look at: reaching
   * the end of the path marks it done in their name.
   */
  marksDoneAtEnd?: boolean;
}

/** One answer to a step's question: its button's words and the guide it starts. */
export interface GuideAnswer {
  labelKey: string;
  path: GuidePath;
}

/**
 * A question a step asks until it is done, whatever already exists: each answer starts its own
 * path, and the answer is kept with the step's progress.
 */
export interface GuideQuestion {
  questionKey: string;
  answers: Record<string, GuideAnswer>;
}

export const tutorialStepStatuses = ["todo", "in_progress", "failed", "done"] as const;
export type TutorialStepStatus = (typeof tutorialStepStatuses)[number];

/** An organization step is done once for everyone; a user step is each person's own. */
export const tutorialStepScopes = ["organization", "user"] as const;
export type TutorialStepScope = (typeof tutorialStepScopes)[number];

/** What a step's card says about it: its status, unless it is turned off or waits outside the browser. */
export type TutorialStepLabel = TutorialStepStatus | "turned_off" | "waiting_for_sign_in";

/** `answer` records the answer to the step's question, sent with it. */
export const tutorialStepActions = ["mark_done", "turn_off", "turn_on", "redo", "answer"] as const;
export type TutorialStepAction = (typeof tutorialStepActions)[number];

/**
 * A step's words, by translation key: the action, its value (the problem the person has without
 * it, then what the application does for them), what it unlocks, and an optional note on who does
 * it.
 */
export interface TutorialStepCopy {
  titleKey: string;
  valueKey: string;
  unlockKeys: readonly string[];
  noteKey?: string;
}

/**
 * What a tutorial says before its first step, when it opens a new stage: a few sentences and the
 * points it brings, by translation key.
 */
export interface TutorialIntroduction {
  textKey: string;
  pointKeys: readonly string[];
}

/** One step of an application's tutorial, defined in the application's own code. */
export interface TutorialStepDefinition {
  /** Unique within the application: `^[a-z][a-z0-9_]{0,63}$`. */
  key: string;
  scope: TutorialStepScope;
  copy: TutorialStepCopy;
  /** The step's own guide; after an answer that is under way, the guide once its status is `in_progress`. */
  path?: GuidePath;
  /** Asked until the step is done; each answer has its own guide. */
  question?: GuideQuestion;
}

/** A tutorial: a set of steps on one subject, in order. */
export interface TutorialDefinition {
  key: string;
  titleKey: string;
  introduction?: TutorialIntroduction;
  steps: TutorialStepDefinition[];
}

/** A step as the person sees it now, from its progress and the application's live reading. */
export interface TutorialStepState {
  key: string;
  status: TutorialStepStatus;
  turnedOff: boolean;
  /** The answer to the step's question; null before one. */
  answer: string | null;
}
