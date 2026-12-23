import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchAgentSessionRuntimeAccess: vi.fn(),
}));

vi.mock("./agent-session-runtime-access.js", () => ({
  fetchAgentSessionRuntimeAccess: mocks.fetchAgentSessionRuntimeAccess,
}));

import {
  clearMainSequenceAiResolvedRuntimeAccess,
  fetchMainSequenceAiAssistantResponse,
  fetchVerifiedAgentSessionRuntimeAccess,
  resolveMainSequenceAiAssistantAccess,
} from "./assistant-endpoint.js";
import { MainSequenceAiError } from "./error-source.js";
import { RuntimeInteractionBlockedError } from "./runtime-interaction.js";
import { createChatBackendConnection } from "./connection.js";

const connection = createChatBackendConnection({ apiBaseUrl: "http://localhost:8000" });

const organizationEnvironmentUid = "environment-uid-91";

function readyRuntimeAccess() {
  return {
    sessionId: "session-uid-91",
    codingAgentId: "agent-uid-91",
    codingAgentServiceId: null,
    mode: "token" as const,
    rpcUrl: "https://agent-runtime.example.test",
    token: "runtime-token",
    isReady: true,
    serviceRuntimeId: "runtime-uid-91",
    ready: null,
    reconciliation: null,
    runtimeInteraction: {
      state: "ready" as const,
      canSubmit: true,
      notice: null,
      operation: null,
      retryAfterMs: null,
    },
    runtimePresence: {
      phase: "serving" as const,
      replicas: { desired: 1, actual: 1 },
      detail: "The Agent is running.",
      observedAt: "2026-09-03T10:00:00Z",
      wake: null,
    },
    detail: null,
  };
}

describe("assistant endpoint resolver", () => {
  beforeEach(() => {
    clearMainSequenceAiResolvedRuntimeAccess();
    mocks.fetchAgentSessionRuntimeAccess.mockReset();
    vi.unstubAllGlobals();
  });

  it("resolves every Agent through its concrete AgentSession runtime access", async () => {
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue(readyRuntimeAccess());
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    const access = await resolveMainSequenceAiAssistantAccess({
      connection,
      currentSessionId: "session-uid-91",
      organizationEnvironmentUid,
      sessionToken: "session-token",
    });

    expect(mocks.fetchAgentSessionRuntimeAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "session-uid-91",
        token: "session-token",
      }),
    );
    expect(access.assistantEndpoint).toBe("https://agent-runtime.example.test");
    expect(access.codingAgentServiceId).toBeNull();
  });

  it("requires a concrete AgentSession id", async () => {
    await expect(
      resolveMainSequenceAiAssistantAccess({
        connection,
        organizationEnvironmentUid,
        sessionToken: "session-token",
      }),
    ).rejects.toThrow("Connecting to the Agent requires a session id.");
  });

  it("sends requests to the runtime resolved from the AgentSession", async () => {
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue(readyRuntimeAccess());
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchMainSequenceAiAssistantResponse({
      connection,
      currentSessionId: "session-uid-91",
      method: "POST",
      organizationEnvironmentUid,
      requestPath: "/api/chat",
      sessionToken: "session-token",
    });

    expect(result.url).toBe("https://agent-runtime.example.test/api/chat");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://agent-runtime.example.test/api/chat",
      expect.objectContaining({ method: "POST" }),
    );
    // ADR 093: the platform's decision is enough; the message is the only request to the Agent.
    expect(fetchMock.mock.calls.map(([, init]) => (init as RequestInit).method)).toEqual(["POST"]);
  });

  it("reports a message this browser could not deliver at once, and never sends it twice", async () => {
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue(readyRuntimeAccess());
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const error = await fetchMainSequenceAiAssistantResponse({
      connection,
      agentName: "Research Planner",
      currentSessionId: "session-uid-91",
      method: "POST",
      organizationEnvironmentUid,
      requestPath: "/api/chat",
      sessionToken: "session-token",
    }).catch((caught: unknown) => caught);

    // A failed request is not a decision about the Agent: never "waking", never blocked.
    expect(error).not.toBeInstanceOf(RuntimeInteractionBlockedError);
    expect(error).toBeInstanceOf(MainSequenceAiError);
    expect(error).toMatchObject({
      code: "agent_unreachable",
      detail: "Failed to fetch",
      rawMessage: "This browser could not reach Research Planner.",
      source: "assistant_backend_http",
    });
    expect(JSON.stringify(error)).not.toContain("runtime-token");
    expect(fetchMock.mock.calls.map(([, init]) => (init as RequestInit).method)).toEqual(["POST"]);
  });

  it("does not call a message the person cancelled unreachable", async () => {
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue(readyRuntimeAccess());
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => {
        controller.abort();
        throw new DOMException("The operation was aborted.", "AbortError");
      }),
    );

    await expect(
      fetchMainSequenceAiAssistantResponse({
        connection,
        currentSessionId: "session-uid-91",
        method: "POST",
        organizationEnvironmentUid,
        requestPath: "/api/chat",
        sessionToken: "session-token",
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: null });
  });

  it("passes the platform's ready decision through without a request to the Agent", async () => {
    const ready = readyRuntimeAccess();
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue(ready);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchVerifiedAgentSessionRuntimeAccess({
        connection,
        agentName: "Research Planner",
        sessionId: "session-uid-91",
        token: "session-token",
      }),
    ).resolves.toBe(ready);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps a message from going out while the platform says the Agent is waking", async () => {
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue({
      ...readyRuntimeAccess(),
      runtimeInteraction: {
        state: "waking" as const,
        canSubmit: false,
        notice: null,
        operation: null,
        retryAfterMs: 2_000,
      },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchMainSequenceAiAssistantResponse({
        connection,
        currentSessionId: "session-uid-91",
        method: "POST",
        organizationEnvironmentUid,
        requestPath: "/api/chat",
        sessionToken: "session-token",
      }),
    ).rejects.toMatchObject({ runtimeInteraction: { state: "waking", retryAfterMs: 2_000 } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never changes a decision the platform blocks", async () => {
    const blockedAccess = {
      ...readyRuntimeAccess(),
      runtimeInteraction: {
        state: "update_required" as const,
        canSubmit: false,
        notice: null,
        operation: null,
        retryAfterMs: null,
      },
    };
    mocks.fetchAgentSessionRuntimeAccess.mockResolvedValue(blockedAccess);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const runtimeAccess = await fetchVerifiedAgentSessionRuntimeAccess({
      connection,
      sessionId: "session-uid-91",
      token: "session-token",
    });

    expect(runtimeAccess).toBe(blockedAccess);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
