import { describe, expect, it, vi } from "vitest";

import {
  createTutorialProgressClient,
  parseTutorialProgress,
  parseTutorialStepAction,
  TutorialProgressContractError,
  TutorialProgressRequestError,
} from "./progress.js";
import { resolveTutorialStepStatus, tutorialProgressCount, tutorialStepLabel } from "./status.js";

const record = {
  key: "explore_tables",
  scope: "organization",
  completed_at: "2026-12-22T10:00:00Z",
  completed_how: "marked",
  answer: null,
  turned_off: false,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("parseTutorialProgress", () => {
  it("reads a progress body", () => {
    expect(parseTutorialProgress({ steps: [record] })).toEqual({ steps: [record] });
  });

  it("refuses what the contract does not allow", () => {
    const refused = [
      null,
      { steps: [record], extra: 1 },
      { steps: [{ ...record, key: "Explore" }] },
      { steps: [{ ...record, scope: "team" }] },
      { steps: [{ ...record, completed_how: null }] },
      { steps: [{ ...record, completed_at: null }] },
      { steps: [{ ...record, answer: "Own database" }] },
      { steps: [{ ...record, note: "" }] },
      { steps: [record, record] },
    ];

    refused.forEach((value) => expect(() => parseTutorialProgress(value)).toThrow(TutorialProgressContractError));
  });
});

describe("parseTutorialStepAction", () => {
  it("takes an answer with the action answer and only with it", () => {
    expect(parseTutorialStepAction({ action: "answer", scope: "organization", answer: "own" })).toEqual({
      action: "answer",
      scope: "organization",
      answer: "own",
    });
    expect(() => parseTutorialStepAction({ action: "answer", scope: "user" })).toThrow(TutorialProgressContractError);
    expect(() => parseTutorialStepAction({ action: "mark_done", scope: "user", answer: "own" })).toThrow(
      TutorialProgressContractError,
    );
  });
});

describe("createTutorialProgressClient", () => {
  it("reads and acts under the application's own path", async () => {
    const send = vi.fn(async () => json({ steps: [record] }));
    const client = createTutorialProgressClient({ basePath: "/tutorial-progress/", send });

    await expect(client.read()).resolves.toEqual({ steps: [record] });
    await client.act("explore_tables", { action: "answer", scope: "organization", answer: "own" });

    expect(send.mock.calls[0]![0]).toBe("/tutorial-progress/");
    expect(send.mock.calls[0]![1]).toMatchObject({ method: "GET" });
    expect(send.mock.calls[1]![0]).toBe("/tutorial-progress/steps/explore_tables/");
    expect(send.mock.calls[1]![1]).toMatchObject({
      method: "POST",
      body: JSON.stringify({ action: "answer", scope: "organization", answer: "own" }),
    });
  });

  it("raises the backend's error status, and never sends a key outside the contract", async () => {
    const client = createTutorialProgressClient({ basePath: "/tutorial-progress", send: async () => json({}, 403) });

    await expect(client.read()).rejects.toBeInstanceOf(TutorialProgressRequestError);
    await expect(client.act("../steps", { action: "mark_done", scope: "user" })).rejects.toBeInstanceOf(
      TutorialProgressContractError,
    );
  });
});

describe("step status", () => {
  it("is done once recorded or read done, else the live reading, else to do", () => {
    expect(resolveTutorialStepStatus(record)).toBe("done");
    expect(resolveTutorialStepStatus({ completed_at: null }, "in_progress")).toBe("in_progress");
    expect(resolveTutorialStepStatus(null, "done")).toBe("done");
    expect(resolveTutorialStepStatus(undefined)).toBe("todo");
  });

  it("says turned off first, then done, then waiting outside the browser", () => {
    expect(tutorialStepLabel({ status: "done", turnedOff: true })).toBe("turned_off");
    expect(tutorialStepLabel({ status: "todo", turnedOff: false }, { waitingForSignIn: true })).toBe(
      "waiting_for_sign_in",
    );
    expect(tutorialProgressCount([
      { status: "done", turnedOff: false },
      { status: "todo", turnedOff: false },
      { status: "done", turnedOff: true },
    ])).toEqual({ done: 1, total: 2 });
  });
});
