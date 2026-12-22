// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";

import { createTutorialGuideStore, tutorialCardStorageKey, tutorialStepsStorageKey } from "./store.js";
import type { GuidePath } from "./types.js";

const text = (name: string) => ({ noteKey: `notes.${name}`, explanationKey: `explanations.${name}` });

const paths: Record<string, GuidePath> = {
  explore: {
    elements: [
      { anchors: ["menu"], ...text("menu") },
      { anchors: ["tables"], ...text("tables") },
    ],
    marksDoneAtEnd: true,
  },
  "explore:own": { elements: [{ anchors: ["secrets"], ...text("secrets") }] },
  sign_in: {
    elements: [{ anchors: ["menu"], ...text("menu") }, { anchors: ["sign-in"], ...text("signIn") }],
    completesOutsideBrowser: true,
  },
};

function newStore() {
  return createTutorialGuideStore({
    resolvePath: (stepKey, answer) => paths[answer ? `${stepKey}:${answer}` : stepKey] ?? null,
    storageKeyPrefix: "test.tutorial",
  });
}

afterEach(() => {
  document.body.innerHTML = "";
  window.localStorage.clear();
});

describe("createTutorialGuideStore", () => {
  it("runs a step's guide to its end and reports it finished, marking it done when its path says so", () => {
    const store = newStore();

    store.getState().start("explore");
    expect(store.getState().guide).toMatchObject({ stepKey: "explore", index: 0, status: "running" });

    store.getState().advance();
    store.getState().advance();

    expect(store.getState().guide).toBeNull();
    expect(store.getState().finished).toEqual([{ stepKey: "explore", marksDone: true }]);
  });

  it("follows an answer's path and keeps the answer through a pause and Continue", () => {
    const store = newStore();

    store.getState().start("explore", "own");
    store.getState().pause();
    expect(store.getState().guide).toMatchObject({ answer: "own", status: "paused" });

    store.getState().resume();
    expect(store.getState().guide).toMatchObject({ answer: "own", status: "running" });
  });

  it("does nothing for a step without a path", () => {
    const store = newStore();

    store.getState().start("unknown");

    expect(store.getState().guide).toBeNull();
  });

  it("jumps to a step of the list and marks it as reached from there", () => {
    const store = newStore();

    store.getState().startAt("explore", 1);

    expect(store.getState().guide).toMatchObject({ index: 1, jumped: true });
  });

  it("waits outside the browser once the last element of such a path is reached", () => {
    const store = newStore();

    store.getState().start("sign_in");
    store.getState().advance();

    expect(store.getState().waitingForSignIn).toEqual(["sign_in"]);
    store.getState().clearWaitingForSignIn("sign_in");
    expect(store.getState().waitingForSignIn).toEqual([]);
  });

  it("remembers a minimized card and a hidden list of steps per person, under the application's prefix", () => {
    const store = newStore();

    store.getState().bindCardUser("person-1");
    store.getState().decideCard(true);
    expect(store.getState().cardOpen).toBe(true);

    store.getState().minimizeCard();
    store.getState().toggleSteps();

    expect(window.localStorage.getItem(tutorialCardStorageKey("test.tutorial", "person-1"))).toBe("1");
    expect(window.localStorage.getItem("test.tutorial.guide-steps-hidden.person-1")).toBe("1");

    const next = newStore();
    next.getState().bindCardUser("person-1");
    next.getState().decideCard(true);

    expect(next.getState().cardOpen).toBe(false);
    expect(next.getState().stepsOpen).toBe(false);
    expect(tutorialStepsStorageKey("test.tutorial", "person-1")).toBe("test.tutorial.guide-steps-hidden.person-1");
  });

  it("tells its subscribers about every change", () => {
    const store = newStore();
    const seen: Array<string | null> = [];
    const unsubscribe = store.subscribe(() => seen.push(store.getState().guide?.stepKey ?? null));

    store.getState().start("explore");
    store.getState().stop();
    unsubscribe();
    store.getState().start("explore");

    expect(seen).toEqual(["explore", null]);
  });
});
