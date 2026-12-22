import { guideStartIndex } from "./engine.js";
import type { GuidePath } from "./types.js";

export interface ActiveGuide {
  stepKey: string;
  /** The answer to the step's question whose path the guide follows; none for the step's own path. */
  answer?: string;
  /** The element of the path the guide waits on. */
  index: number;
  status: "running" | "paused";
  /** Changes on every start and Continue, so the highlight starts over. */
  run: number;
  /**
   * The element was chosen in the panel's list of steps: until it is on the page, the guide shows
   * the way to it from the nearest earlier step that is.
   */
  jumped?: boolean;
}

export interface TutorialGuideState {
  guide: ActiveGuide | null;
  /** Steps whose guide reached its end and that now complete outside the browser. */
  waitingForSignIn: string[];
  /**
   * Guides that reached the end of their path, for the application to act on: read the steps
   * again, or mark the step done when its path says so (`marksDoneAtEnd`).
   */
  finished: { stepKey: string; marksDone: boolean }[];
  /** The one-step card. */
  cardOpen: boolean;
  /** The step the card shows after paging with its arrows; null shows its default step. */
  cardStepKey: string | null;
  /** The person whose minimized card and hidden list of steps are remembered. */
  cardUserUid: string;
  /** The card was already opened, minimized or kept closed for this person on this page. */
  cardDecided: boolean;
  /** The guide panel lists every step of the path, unless the person hid it. */
  stepsOpen: boolean;
  /**
   * Starts the guide of a step where the person already is on the page (`guideStartIndex`): its
   * own path, or with `answer` the path of that answer to its question. Nothing happens without a
   * path.
   */
  start: (stepKey: string, answer?: string) => void;
  /** The waited-on element was clicked: the next one, or the end of the guide after the last. */
  advance: () => void;
  /** A step chosen in the panel's list: the guide waits on that element. It never navigates. */
  jump: (index: number) => void;
  /** A step chosen in the step card's list: starts the step's guide, then jumps to that element. */
  startAt: (stepKey: string, index: number, answer?: string) => void;
  /** Opens or closes the panel's list of steps, and remembers it for this person. */
  toggleSteps: () => void;
  /** The person clicked somewhere else, or the highlighted element went away. */
  pause: () => void;
  /** Continue: the highlight starts again where the person is, as `start` does. */
  resume: () => void;
  /** Close or Escape. */
  stop: () => void;
  clearWaitingForSignIn: (stepKey: string) => void;
  /** The application took the finished guides. */
  clearFinished: () => void;
  /** The signed-in person; another person starts with an undecided, closed card. */
  bindCardUser: (userUid: string) => void;
  /**
   * Opens the card the first time the person has a pending step on this page, unless they
   * minimized it before. Decides once.
   */
  decideCard: (hasPendingStep: boolean) => void;
  /** Opens the card, on a step or on its default step, and forgets that it was minimized. */
  openCard: (stepKey?: string | null) => void;
  /** The card collapses and stays minimized on the next visits. */
  minimizeCard: () => void;
  /** Pages the card to a step; null returns it to its default step. */
  showCardStep: (stepKey: string | null) => void;
  /** The person signed out: nothing of their guide is kept. */
  reset: () => void;
}

/** A step's guide: its own path, or with `answer` the path of that answer to its question. */
export type TutorialGuidePathResolver = (stepKey: string, answer?: string | null) => GuidePath | null;

export interface TutorialGuideStateOptions {
  resolvePath: TutorialGuidePathResolver;
  /**
   * The start of the two `localStorage` keys this browser remembers per person:
   * `<prefix>.card-minimized.<user uid>` and `<prefix>.guide-steps-hidden.<user uid>`. Each
   * application uses its own.
   */
  storageKeyPrefix: string;
}

type SetTutorialGuideState = (
  partial: Partial<TutorialGuideState> | ((state: TutorialGuideState) => Partial<TutorialGuideState>),
) => void;

/**
 * A flag remembered in this browser only (`localStorage`, one key per person). It is a per-viewer
 * convenience, not a record: storage can be missing, blocked or cleared, and then the default
 * holds for this page.
 */
function storedFlag(key: string) {
  return {
    read() {
      try {
        return window.localStorage.getItem(key) === "1";
      } catch {
        return false;
      }
    },
    write(on: boolean) {
      try {
        if (on) {
          window.localStorage.setItem(key, "1");
        } else {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Storage is unavailable: the state holds for this page only.
      }
    },
  };
}

/** The `localStorage` key of a person's minimized card. */
export function tutorialCardStorageKey(storageKeyPrefix: string, userUid: string) {
  return `${storageKeyPrefix}.card-minimized.${userUid}`;
}

/** The `localStorage` key of a person's hidden list of steps. */
export function tutorialStepsStorageKey(storageKeyPrefix: string, userUid: string) {
  return `${storageKeyPrefix}.guide-steps-hidden.${userUid}`;
}

const closedCard = { cardOpen: false, cardStepKey: null, cardDecided: false };

/**
 * The guided walkthrough's and the step card's state, as a state creator: pass it to zustand's
 * `create`, or to `createTutorialGuideStore` without zustand. It lives in memory: a reload starts
 * without a guide and without a step waiting outside the browser. Only whether the person minimized
 * the card, and whether they keep the guide's list of steps open, is remembered in this browser.
 */
export function createTutorialGuideState({ resolvePath, storageKeyPrefix }: TutorialGuideStateOptions) {
  let runs = 0;
  const cardMinimized = (userUid: string) =>
    userUid ? storedFlag(tutorialCardStorageKey(storageKeyPrefix, userUid)) : null;
  const stepsHidden = (userUid: string) =>
    userUid ? storedFlag(tutorialStepsStorageKey(storageKeyPrefix, userUid)) : null;

  function markWaitingAtEnd(stepKey: string, answer: string | undefined, index: number, waiting: string[]) {
    const path = resolvePath(stepKey, answer);

    if (!path?.completesOutsideBrowser || index !== path.elements.length - 1 || waiting.includes(stepKey)) {
      return waiting;
    }

    return [...waiting, stepKey];
  }

  return (set: SetTutorialGuideState, get: () => TutorialGuideState): TutorialGuideState => ({
    guide: null,
    waitingForSignIn: [],
    finished: [],
    ...closedCard,
    cardUserUid: "",
    stepsOpen: true,
    start: (stepKey, answer) => {
      const path = resolvePath(stepKey, answer);

      if (!path) {
        return;
      }

      const { cardOpen, cardUserUid } = get();

      // The card would cover the highlights: starting from it minimizes it.
      if (cardOpen) {
        cardMinimized(cardUserUid)?.write(true);
      }

      const index = typeof document === "undefined" ? 0 : guideStartIndex(document, path);

      runs += 1;
      set((state) => ({
        guide: { stepKey, ...(answer ? { answer } : {}), index, status: "running", run: runs },
        waitingForSignIn: markWaitingAtEnd(stepKey, answer, index, state.waitingForSignIn),
        cardOpen: false,
        cardStepKey: null,
        cardDecided: true,
      }));
    },
    advance: () => {
      const guide = get().guide;
      const path = guide ? resolvePath(guide.stepKey, guide.answer) : null;

      if (!guide || guide.status !== "running" || !path) {
        return;
      }

      const index = guide.index + 1;

      if (index >= path.elements.length) {
        set((state) => ({
          guide: null,
          finished: [...state.finished, { stepKey: guide.stepKey, marksDone: Boolean(path.marksDoneAtEnd) }],
        }));
        return;
      }

      set((state) => ({
        guide: { stepKey: guide.stepKey, answer: guide.answer, index, status: guide.status, run: guide.run },
        waitingForSignIn: markWaitingAtEnd(guide.stepKey, guide.answer, index, state.waitingForSignIn),
      }));
    },
    jump: (index) => {
      const guide = get().guide;
      const path = guide ? resolvePath(guide.stepKey, guide.answer) : null;

      if (!guide || guide.status !== "running" || !path || index === guide.index || !path.elements[index]) {
        return;
      }

      set((state) => ({
        guide: { ...guide, index, jumped: true },
        waitingForSignIn: markWaitingAtEnd(guide.stepKey, guide.answer, index, state.waitingForSignIn),
      }));
    },
    startAt: (stepKey, index, answer) => {
      get().start(stepKey, answer);

      if (get().guide?.stepKey === stepKey) {
        get().jump(index);
      }
    },
    toggleSteps: () => {
      const stepsOpen = !get().stepsOpen;

      stepsHidden(get().cardUserUid)?.write(!stepsOpen);
      set({ stepsOpen });
    },
    pause: () => {
      const guide = get().guide;

      if (guide?.status === "running") {
        set({ guide: { ...guide, status: "paused" } });
      }
    },
    resume: () => {
      const guide = get().guide;

      if (guide) {
        get().start(guide.stepKey, guide.answer);
      }
    },
    stop: () => set({ guide: null }),
    clearWaitingForSignIn: (stepKey) =>
      set((state) =>
        state.waitingForSignIn.includes(stepKey)
          ? { waitingForSignIn: state.waitingForSignIn.filter((key) => key !== stepKey) }
          : state,
      ),
    clearFinished: () => set((state) => (state.finished.length > 0 ? { finished: [] } : state)),
    bindCardUser: (cardUserUid) => {
      if (get().cardUserUid !== cardUserUid) {
        set({ cardUserUid, ...closedCard, stepsOpen: !(stepsHidden(cardUserUid)?.read() ?? false) });
      }
    },
    decideCard: (hasPendingStep) => {
      const { cardDecided, cardUserUid } = get();

      if (cardDecided || !hasPendingStep || !cardUserUid) {
        return;
      }

      set({ cardDecided: true, cardOpen: !(cardMinimized(cardUserUid)?.read() ?? false) });
    },
    openCard: (cardStepKey = null) => {
      cardMinimized(get().cardUserUid)?.write(false);
      set({ cardOpen: true, cardStepKey, cardDecided: true });
    },
    minimizeCard: () => {
      cardMinimized(get().cardUserUid)?.write(true);
      set({ cardOpen: false, cardStepKey: null, cardDecided: true });
    },
    showCardStep: (cardStepKey) => set({ cardStepKey }),
    reset: () =>
      set({ guide: null, waitingForSignIn: [], finished: [], ...closedCard, cardUserUid: "", stepsOpen: true }),
  });
}

/** What the SDK's guide components read: a zustand store, or one from `createTutorialGuideStore`. */
export interface TutorialGuideStore {
  getState: () => TutorialGuideState;
  subscribe: (listener: () => void) => () => void;
}

/** A store for the guide without zustand, for an application that keeps state another way. */
export function createTutorialGuideStore(options: TutorialGuideStateOptions): TutorialGuideStore & {
  setState: SetTutorialGuideState;
} {
  const listeners = new Set<() => void>();
  let state: TutorialGuideState;
  const set: SetTutorialGuideState = (partial) => {
    const next = typeof partial === "function" ? partial(state) : partial;

    if (next === state) {
      return;
    }

    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };

  state = createTutorialGuideState(options)(set, () => state);

  return {
    getState: () => state,
    setState: set,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
