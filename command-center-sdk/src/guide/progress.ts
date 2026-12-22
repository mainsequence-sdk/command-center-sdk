import {
  tutorialStepActions,
  tutorialStepScopes,
  type TutorialStepAction,
  type TutorialStepScope,
} from "./types.js";

/** The progress body an application's backend returns. */
export const TUTORIAL_PROGRESS_CONTRACT = "command-center.tutorial_progress@v1";
export const TUTORIAL_PROGRESS_SCHEMA_ID = "urn:mainsequence:command-center-sdk:schema:tutorial-progress:v1";
/** The action on one step an application's backend receives. */
export const TUTORIAL_STEP_ACTION_CONTRACT = "command-center.tutorial_step_action@v1";
export const TUTORIAL_STEP_ACTION_SCHEMA_ID = "urn:mainsequence:command-center-sdk:schema:tutorial-step-action:v1";

/** A step key, and an answer: lowercase words joined by `_`, at most 64 characters. */
const keyPattern = /^[a-z][a-z0-9_]{0,63}$/u;

export const tutorialCompletedHows = ["recorded", "marked"] as const;
/** `recorded`: the backend saw what completes the step. `marked`: a person marked it done. */
export type TutorialCompletedHow = (typeof tutorialCompletedHows)[number];

/**
 * What an application's backend keeps of one step: the Organization's record for an organization
 * step, the person's own for a user step. Only steps with a record are listed.
 */
export interface TutorialStepRecord {
  key: string;
  scope: TutorialStepScope;
  completed_at: string | null;
  completed_how: TutorialCompletedHow | null;
  /** The answer to the step's question; null before one. */
  answer: string | null;
  /** The caller's own choice, on organization steps too. */
  turned_off: boolean;
}

/** `command-center.tutorial_progress@v1`. */
export interface TutorialProgress {
  steps: TutorialStepRecord[];
}

/** `command-center.tutorial_step_action@v1`: `answer` comes with the action `answer` and only with it. */
export interface TutorialStepActionRequest {
  action: TutorialStepAction;
  scope: TutorialStepScope;
  answer?: string;
}

/** A progress body or a request that does not follow the contract. */
export class TutorialProgressContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TutorialProgressContractError";
  }
}

/** The application's backend answered a progress request with an error status. */
export class TutorialProgressRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`The tutorial progress request failed with status ${status}.`);
    this.name = "TutorialProgressRequestError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<Value extends string>(values: readonly Value[], value: unknown): value is Value {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function onlyFields(value: Record<string, unknown>, fields: readonly string[], what: string) {
  const extra = Object.keys(value).filter((field) => !fields.includes(field));

  if (extra.length > 0) {
    throw new TutorialProgressContractError(`${what} has fields the contract does not define: ${extra.join(", ")}.`);
  }
}

/** Whether `value` is a step key or an answer: lowercase words joined by `_`, at most 64 characters. */
export function isTutorialKey(value: unknown): value is string {
  return typeof value === "string" && keyPattern.test(value);
}

const recordFields = ["key", "scope", "completed_at", "completed_how", "answer", "turned_off"] as const;

function parseRecord(value: unknown, index: number): TutorialStepRecord {
  const what = `Step ${index}`;

  if (!isRecord(value)) {
    throw new TutorialProgressContractError(`${what} is not an object.`);
  }

  onlyFields(value, recordFields, what);

  const { key, scope, completed_at, completed_how, answer, turned_off } = value;

  if (!isTutorialKey(key)) {
    throw new TutorialProgressContractError(`${what} has no valid key.`);
  }
  if (!isOneOf(tutorialStepScopes, scope)) {
    throw new TutorialProgressContractError(`${what} has no valid scope.`);
  }
  if (completed_at !== null && (typeof completed_at !== "string" || Number.isNaN(Date.parse(completed_at)))) {
    throw new TutorialProgressContractError(`${what} has no valid completed_at.`);
  }
  if (completed_how !== null && !isOneOf(tutorialCompletedHows, completed_how)) {
    throw new TutorialProgressContractError(`${what} has no valid completed_how.`);
  }
  if ((completed_at === null) !== (completed_how === null)) {
    throw new TutorialProgressContractError(`${what} has completed_how without completed_at, or the reverse.`);
  }
  if (answer !== null && !isTutorialKey(answer)) {
    throw new TutorialProgressContractError(`${what} has no valid answer.`);
  }
  if (typeof turned_off !== "boolean") {
    throw new TutorialProgressContractError(`${what} has no valid turned_off.`);
  }

  return { key, scope, completed_at, completed_how, answer, turned_off };
}

/**
 * Reads a progress body strictly: any other field, or a value outside the contract, throws
 * `TutorialProgressContractError`. A step key appears at most once per scope.
 */
export function parseTutorialProgress(value: unknown): TutorialProgress {
  if (!isRecord(value) || !Array.isArray(value.steps)) {
    throw new TutorialProgressContractError("The progress body is not an object with a steps list.");
  }

  onlyFields(value, ["steps"], "The progress body");

  const steps = value.steps.map(parseRecord);
  const seen = new Set<string>();

  steps.forEach((step) => {
    const id = `${step.scope}:${step.key}`;

    if (seen.has(id)) {
      throw new TutorialProgressContractError(`Step ${step.key} appears twice for the ${step.scope} scope.`);
    }

    seen.add(id);
  });

  return { steps };
}

/** Reads an action request strictly, as a backend does before applying it. */
export function parseTutorialStepAction(value: unknown): TutorialStepActionRequest {
  if (!isRecord(value)) {
    throw new TutorialProgressContractError("The action is not an object.");
  }

  onlyFields(value, ["action", "scope", "answer"], "The action");

  const { action, scope, answer } = value;

  if (!isOneOf(tutorialStepActions, action)) {
    throw new TutorialProgressContractError("The action has no valid action.");
  }
  if (!isOneOf(tutorialStepScopes, scope)) {
    throw new TutorialProgressContractError("The action has no valid scope.");
  }
  if (action === "answer" ? !isTutorialKey(answer) : answer !== undefined) {
    throw new TutorialProgressContractError("Only the action answer takes an answer, and it must have one.");
  }

  return answer === undefined ? { action, scope } : { action, scope, answer: answer as string };
}

/**
 * Sends a request to the application's own backend and returns its response: `fetch` on a local
 * page, or the SDK's `fetchFastApi` for the application's release inside Command Center.
 */
export type TutorialProgressSend = (path: string, init: RequestInit) => Promise<Response>;

export interface TutorialProgressClientOptions {
  /**
   * Where the application's backend serves its progress, such as `/tutorial-progress`: the read
   * is `GET <basePath>/` and an action `POST <basePath>/steps/<step key>/`.
   */
  basePath: string;
  send: TutorialProgressSend;
}

export interface TutorialProgressClient {
  /** The steps with a record: the Organization's and the caller's own. */
  read: (options?: { signal?: AbortSignal }) => Promise<TutorialProgress>;
  /** Applies one action and returns the progress as the read does. */
  act: (
    stepKey: string,
    request: TutorialStepActionRequest,
    options?: { signal?: AbortSignal },
  ) => Promise<TutorialProgress>;
}

/**
 * A client for an application's own tutorial progress. The SDK knows no backend: the application
 * names the path and sends the request. The application's backend identifies the person on its
 * own; the client never sends who it is.
 */
export function createTutorialProgressClient({ basePath, send }: TutorialProgressClientOptions): TutorialProgressClient {
  const base = basePath.replace(/\/+$/u, "");

  async function receive(response: Response) {
    if (!response.ok) {
      throw new TutorialProgressRequestError(response.status);
    }

    return parseTutorialProgress(await response.json());
  }

  return {
    read: async ({ signal } = {}) =>
      receive(await send(`${base}/`, { method: "GET", headers: { accept: "application/json" }, signal })),
    act: async (stepKey, request, { signal } = {}) => {
      if (!isTutorialKey(stepKey)) {
        throw new TutorialProgressContractError("The step key is not valid.");
      }

      const body = parseTutorialStepAction(request);

      return receive(
        await send(`${base}/steps/${stepKey}/`, {
          method: "POST",
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify(body),
          signal,
        }),
      );
    },
  };
}
