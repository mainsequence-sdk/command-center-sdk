import { useSyncExternalStore } from "react";

import type { TutorialGuideState, TutorialGuideStore } from "../store.js";

/**
 * Reads part of the guide's state and renders again when it changes. `select` returns a value
 * already in the state (a field or an action), or a primitive, never a new object.
 */
export function useTutorialGuide<Selected>(
  store: TutorialGuideStore,
  select: (state: TutorialGuideState) => Selected,
): Selected {
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.getState()),
    () => select(store.getState()),
  );
}

/** Resolves an application's translation key, with interpolation values. */
export type TranslateGuideText = (key: string, values?: Readonly<Record<string, string | number>>) => string;
