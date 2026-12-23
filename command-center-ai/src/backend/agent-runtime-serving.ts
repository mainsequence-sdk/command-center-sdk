import { resolveRequestUrl, type ChatBackendConnection } from "./connection.js";
import type { AgentRuntimeInteraction, AgentRuntimePresence } from "./runtime-interaction.js";

// ADR 093: the platform answers "ready" for every deployed Agent, idle or not, so
// Command Center confirms that the Agent answers before it treats "ready" as ready.

export const AGENT_RUNTIME_CLIENT_WAKING_CODE = "agent_runtime_client_waking";
export const AGENT_RUNTIME_CLIENT_UNREACHABLE_CODE = "agent_runtime_client_unreachable";
/**
 * How long a wake may run before the surface says it is taking longer than expected, and how
 * long checks may go without any answer before the chat stops calling that a start.
 */
export const AGENT_RUNTIME_WAKE_DEADLINE_MS = 5 * 60_000;
/** Pause between two verifications while the Agent is starting. */
export const AGENT_RUNTIME_WAKING_RETRY_MS = 3_000;
/** Pause between two verifications once the Agent counts as unreachable. */
export const AGENT_RUNTIME_UNREACHABLE_RETRY_MS = 10_000;
/** A successful verification is trusted this long, so one send costs at most one check. */
export const AGENT_RUNTIME_SERVING_MEMO_MS = 15_000;
/** The first check gives up quickly so the surface can say "starting" at once. */
export const AGENT_RUNTIME_FIRST_CHECK_TIMEOUT_MS = 3_000;
/** Later checks wait, so they return the moment the Agent is up. */
export const AGENT_RUNTIME_WAKING_CHECK_TIMEOUT_MS = 20_000;

// A 502, 503 or 504 means the Agent is not up yet.
const NOT_SERVING_STATUSES = new Set([502, 503, 504]);

const servingVerifiedAtByUrl = new Map<string, number>();

interface AgentRuntimeWakeRecord {
  startedAt: number;
  lastFailedAt: number;
  /** First check of the current run of checks that got no answer at all; null after a gateway answer. */
  unansweredSince: number | null;
}

const wakeByUrl = new Map<string, AgentRuntimeWakeRecord>();

function createAbortError() {
  return new DOMException("The readiness check was aborted.", "AbortError");
}

/**
 * What one check learned. `starting`: a gateway answered 502, 503 or 504 for an Agent that is
 * not up. `no-answer`: the request failed or timed out, and the browser does not say why: an
 * Agent that is still starting, a network failure and a refused origin all look the same.
 */
export type AgentRuntimeProbeResult = "serving" | "starting" | "no-answer";

/** One request to the Agent's information route. Rejects only when the caller aborted. */
export async function probeAgentRuntimeServing({
  connection,
  fetchImpl = fetch,
  signal,
  timeoutMs,
  token,
  url,
}: {
  connection: ChatBackendConnection;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal | null;
  timeoutMs: number;
  token: string;
  url: string;
}): Promise<AgentRuntimeProbeResult> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onCallerAbort = () => controller.abort();
  signal?.addEventListener("abort", onCallerAbort, { once: true });

  try {
    const response = await fetchImpl(resolveRequestUrl(connection, url, "agent-runtime"), {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    return NOT_SERVING_STATUSES.has(response.status) ? "starting" : "serving";
  } catch {
    if (signal?.aborted) {
      throw createAbortError();
    }
    return "no-answer";
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onCallerAbort);
  }
}

export interface AgentRuntimeServingVerdict {
  serving: boolean;
  /** When this client first saw the Agent not answering; null while it serves. */
  wakeStartedAt: number | null;
  /**
   * When the current run of checks without any answer began, once it has outlasted the
   * allowance for a start; null before that, and while a gateway answers for the Agent.
   */
  unreachableSince: number | null;
}

export async function verifyAgentRuntimeServing({
  connection,
  fetchImpl,
  now = () => Date.now(),
  signal,
  token,
  url,
}: {
  connection: ChatBackendConnection;
  fetchImpl?: typeof fetch;
  now?: () => number;
  signal?: AbortSignal | null;
  token: string;
  url: string;
}): Promise<AgentRuntimeServingVerdict> {
  const verifiedAt = servingVerifiedAtByUrl.get(url);
  if (verifiedAt !== undefined && now() - verifiedAt < AGENT_RUNTIME_SERVING_MEMO_MS) {
    return { serving: true, wakeStartedAt: null, unreachableSince: null };
  }

  const result = await probeAgentRuntimeServing({
    connection,
    fetchImpl,
    signal,
    timeoutMs: wakeByUrl.has(url)
      ? AGENT_RUNTIME_WAKING_CHECK_TIMEOUT_MS
      : AGENT_RUNTIME_FIRST_CHECK_TIMEOUT_MS,
    token,
    url,
  });

  if (result === "serving") {
    servingVerifiedAtByUrl.set(url, now());
    wakeByUrl.delete(url);
    return { serving: true, wakeStartedAt: null, unreachableSince: null };
  }

  servingVerifiedAtByUrl.delete(url);
  const failedAt = now();
  const previous = wakeByUrl.get(url);
  // Nobody asked for a while (the chat was closed, the tab hidden), so the Agent may have gone
  // idle again: it gets the whole allowance for a start, not what was left of the old one.
  const current =
    previous && failedAt - previous.lastFailedAt < AGENT_RUNTIME_WAKE_DEADLINE_MS ? previous : null;
  const unansweredSince = result === "no-answer" ? (current?.unansweredSince ?? failedAt) : null;
  const startedAt = current?.startedAt ?? failedAt;
  wakeByUrl.set(url, { startedAt, lastFailedAt: failedAt, unansweredSince });

  return {
    serving: false,
    wakeStartedAt: startedAt,
    unreachableSince:
      unansweredSince !== null && failedAt - unansweredSince >= AGENT_RUNTIME_WAKE_DEADLINE_MS
        ? unansweredSince
        : null,
  };
}

/** A request to the Agent failed at the network level: stop trusting the last verification. */
export function forgetAgentRuntimeServing(url?: string | null) {
  if (url) {
    servingVerifiedAtByUrl.delete(url);
    return;
  }
  servingVerifiedAtByUrl.clear();
}

export function resetAgentRuntimeServingState() {
  servingVerifiedAtByUrl.clear();
  wakeByUrl.clear();
}

function resolveAgentDisplayName(agentName: string | null | undefined) {
  return agentName?.trim() || "The agent";
}

/** The decision shown while an Agent the platform calls ready does not answer yet. */
export function buildClientWakingRuntimeState({
  agentName,
  now = Date.now(),
  wakeStartedAt,
}: {
  agentName?: string | null;
  now?: number;
  wakeStartedAt: number;
}): { runtimeInteraction: AgentRuntimeInteraction; runtimePresence: AgentRuntimePresence } {
  const name = resolveAgentDisplayName(agentName);
  // The client does not know whether the Agent was idle, only that it does not answer yet.
  const message = `${name} has not answered yet and may still be starting. You can write as soon as it is ready.`;

  return {
    runtimeInteraction: {
      state: "waking",
      canSubmit: false,
      notice: {
        code: AGENT_RUNTIME_CLIENT_WAKING_CODE,
        severity: "info",
        title: `Starting ${agentName?.trim() || "the agent"}`,
        message,
      },
      operation: null,
      retryAfterMs: AGENT_RUNTIME_WAKING_RETRY_MS,
    },
    runtimePresence: {
      phase: "starting",
      replicas: { desired: null, actual: null },
      // Same text as the notice, so the status lines do not repeat it.
      detail: message,
      observedAt: new Date(now).toISOString(),
      wake: {
        operationUid: `client-wake-${wakeStartedAt}`,
        state: "in_progress",
        requestedAt: new Date(wakeStartedAt).toISOString(),
        deadlineAt: new Date(wakeStartedAt + AGENT_RUNTIME_WAKE_DEADLINE_MS).toISOString(),
      },
    },
  };
}

/**
 * The decision once checks have gone without any answer for the whole allowance. It blocks like
 * `waking` and keeps its retry delay, so the chat recovers by itself when the Agent answers, but
 * it no longer claims a start: the Agent may be running and only this browser cannot reach it.
 */
export function buildClientUnreachableRuntimeState({
  agentName,
  now = Date.now(),
  unreachableSince,
}: {
  agentName?: string | null;
  now?: number;
  unreachableSince: number;
}): { runtimeInteraction: AgentRuntimeInteraction; runtimePresence: AgentRuntimePresence } {
  const name = resolveAgentDisplayName(agentName);
  const nameInSentence = agentName?.trim() || "the agent";
  const message =
    `${name} may be running, but this browser gets no answer from it. ` +
    "Check your network, VPN and browser extensions, then check again. If it continues, ask your " +
    `administrator whether this site is allowed to connect to ${nameInSentence}.`;

  return {
    runtimeInteraction: {
      state: "unavailable",
      canSubmit: false,
      notice: {
        code: AGENT_RUNTIME_CLIENT_UNREACHABLE_CODE,
        severity: "warning",
        title: `Cannot reach ${nameInSentence}`,
        message,
      },
      operation: null,
      retryAfterMs: AGENT_RUNTIME_UNREACHABLE_RETRY_MS,
    },
    runtimePresence: {
      phase: "observing",
      replicas: { desired: null, actual: null },
      detail: message,
      observedAt: new Date(now).toISOString(),
      // The clock of the wait. Its deadline also bounds a message held since before it passed.
      wake: {
        operationUid: `client-wake-${unreachableSince}`,
        state: "expired",
        requestedAt: new Date(unreachableSince).toISOString(),
        deadlineAt: new Date(unreachableSince + AGENT_RUNTIME_WAKE_DEADLINE_MS).toISOString(),
      },
    },
  };
}

/** Whether a decision is the client's own "this browser gets no answer from the Agent". */
export function isClientUnreachableRuntimeInteraction(
  interaction: AgentRuntimeInteraction | null | undefined,
) {
  return interaction?.notice?.code === AGENT_RUNTIME_CLIENT_UNREACHABLE_CODE;
}

export const AGENT_RUNTIME_CLIENT_CHECK_RETRYING_CODE = "agent_runtime_client_check_retrying";

/**
 * The decision for a selected session whose first verification has not come back: locked, and
 * silent, so an Agent that answers at once shows nothing. Once a check has failed the lock
 * says why, so it never looks like a frozen composer.
 */
export function buildClientCheckingRuntimeInteraction({
  agentName,
  retrying = false,
}: {
  agentName?: string | null;
  retrying?: boolean;
} = {}): AgentRuntimeInteraction {
  return {
    state: "checking",
    canSubmit: false,
    notice: retrying
      ? {
          code: AGENT_RUNTIME_CLIENT_CHECK_RETRYING_CODE,
          severity: "warning",
          title: "Still checking",
          message: `Could not confirm that ${resolveAgentDisplayName(agentName).replace(/^The /, "the ")} is ready. Trying again.`,
        }
      : null,
    operation: null,
    retryAfterMs: null,
  };
}
