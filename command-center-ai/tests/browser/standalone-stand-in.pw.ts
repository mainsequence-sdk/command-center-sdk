import { expect, test, type Page } from "@playwright/test";
import type { StandIn } from "../../standalone/stand-in";

// The standalone application on the scripted stand-in (`standalone/README.md`): what a person does
// first with the chat, in a real browser. The stand-in prefills the connect form but the token and
// takes any token, and its Agent streams reasoning, a tool call, and text that echoes the message.

const message = "What is in the notes?";

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function connect(page: Page, url = "/?stand-in") {
  await page.goto(url);
  await expect(page.getByLabel("Platform API URL")).toHaveValue("https://platform.stand-in.test");
  await expect(page.getByLabel("Access token")).toHaveValue("");
  await page.getByLabel("Access token").fill("any-token");
  await page.getByRole("button", { name: "Connect" }).click();

  // Ready to write: the default session is open, the Agent answered its check, and the composer is
  // enabled with its usual words.
  const composer = page.getByPlaceholder("Write a message");
  await expect(composer).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Send message" })).toBeVisible();
  return composer;
}

test("connects, sends a message, and streams the reply in", async ({ page }) => {
  const pageErrors = collectPageErrors(page);
  const composer = await connect(page);

  await composer.fill(message);
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByText(`You wrote: "${message}".`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("The scripted stand-in answered as Swift 1 (Stand-in Cloud)")).toBeVisible();
  // The reasoning and the tool call are folded under one line that counts the tool.
  const work = page.locator("button[aria-expanded]", { hasText: "Reasoning" });
  await expect(work).toContainText("1 tool");
  await work.click();
  await expect(page.locator('[data-tool-name="stand_in_search"]')).toContainText("Done");

  // The run is over and the composer takes the next message.
  await expect(composer).toBeEnabled();
  expect(pageErrors).toEqual([]);
});

test("polls through pending runtime evidence and sends the held message once", async ({ page }) => {
  const retryAfterMs = 2_000;
  const notice = {
    code: "runtime_evidence_pending",
    severity: "info",
    title: "The Agent is not available",
    message: "The platform is confirming the Agent's new revision.",
  };
  const pageErrors = collectPageErrors(page);
  await page.clock.install();
  const composer = await connect(page);
  const scenario = await page.evaluateHandle(({ notice, retryAfterMs }) => {
    const standIn = (window as Window & { chatStandIn: StandIn }).chatStandIn;
    const fetch = window.fetch.bind(window);
    const checks: Array<{ requestedAt: number; blockedAt?: number }> = [];

    window.fetch = async (input, init) => {
      if (
        !(input instanceof Request) || input.method !== "POST" ||
        !new URL(input.url).pathname.endsWith("/resolve-runtime-access/")
      ) {
        return fetch(input, init);
      }

      const check: (typeof checks)[number] = { requestedAt: performance.now() };
      checks.push(check);
      const pending = checks.length <= 2;
      const response = await fetch(input, init);
      if (!pending || !response.ok) return response;

      const access = await response.json();
      check.blockedAt = performance.now();
      return Response.json({
        ...access,
        mode: "unavailable",
        rpc_url: null,
        token: null,
        is_ready: false,
        runtime_interaction: {
          state: "unavailable",
          can_submit: false,
          notice,
          operation: null,
          retry_after_ms: retryAfterMs,
        },
        runtime_presence: { ...access.runtime_presence, phase: "observing", detail: notice.message },
      });
    };

    return {
      snapshot: () => ({ checks, sends: standIn.findRequests("POST", "/api/chat").length }),
    };
  }, { notice, retryAfterMs });

  await composer.fill(message);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(notice.message, { exact: true }).first()).toBeVisible();
  await expect(page.locator("[data-runtime-status]").first()).toBeVisible();
  expect(await scenario.evaluate((state) => state.snapshot().sends)).toBe(0);

  await expect(page.getByText(`You wrote: "${message}".`)).toHaveCount(1, { timeout: 15_000 });
  await expect(composer).toBeEnabled();
  const { checks, sends } = await scenario.evaluate((state) => state.snapshot());
  // Admission blocked the send, two background checks found pending then ready, and the
  // resumed send obtained its own ready admission before reaching the Agent.
  expect(checks).toHaveLength(4);
  for (const [index, check] of checks.slice(0, 2).entries()) {
    expect(check.blockedAt).toBeDefined();
    const elapsedMs = checks[index + 1]!.requestedAt - check.blockedAt!;
    expect(elapsedMs).toBeGreaterThanOrEqual(retryAfterMs - 20);
    expect(elapsedMs).toBeLessThan(retryAfterMs + 1_000);
  }
  expect(sends).toBe(1);
  await expect(page.getByText(notice.message, { exact: true })).toHaveCount(0);

  await page.clock.runFor(retryAfterMs + 500);
  expect(await scenario.evaluate((state) => state.snapshot())).toEqual({ checks, sends: 1 });
  expect(pageErrors).toEqual([]);
});

test("says an Agent it cannot reach is unreachable, then recovers without sending by itself", async ({ page }, testInfo) => {
  const pageErrors = collectPageErrors(page);
  await page.clock.install();
  const composer = await connect(page);
  const scenario = await page.evaluateHandle(() => {
    const standIn = (window as Window & { chatStandIn: StandIn }).chatStandIn;
    const fetch = window.fetch.bind(window);
    const state = { blocked: true, failedChecks: 0 };
    // What a page sees when the network or CORS stops its request to the Agent.
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const method = input instanceof Request ? input.method : (init?.method ?? "GET");
      if (state.blocked && method === "GET" && url.pathname.endsWith("/api/chat")) {
        state.failedChecks += 1;
        throw new TypeError("Failed to fetch");
      }
      return fetch(input, init);
    };
    return {
      restore: () => { state.blocked = false; },
      snapshot: () => ({
        failedChecks: state.failedChecks,
        sends: standIn.findRequests("POST", "/api/chat").length,
      }),
    };
  });

  // The last successful check is trusted for fifteen seconds; the send then meets the failure.
  await page.clock.runFor(20_000);
  await composer.fill(message);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/has not answered yet and may still be starting/).first()).toBeVisible();
  await expect(page.getByText(/was idle/)).toHaveCount(0);

  // Step through the allowance so every check of the poller gets to run and fail.
  const unreachable = page.getByText(/^Cannot reach /).first();
  for (let elapsed = 0; elapsed < 420_000 && !(await unreachable.isVisible()); elapsed += 5_000) {
    await page.clock.runFor(5_000);
  }
  await expect(unreachable).toBeVisible();
  await expect(page.getByText(/may still be starting/)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("unreachable.png") });

  // The held message gives up as not sent; nothing reached the Agent.
  await page.clock.runFor(40_000);
  await expect(page.getByText(/Your message was not sent/).first()).toBeVisible();
  const checkAgain = page.getByRole("button", { name: "Check again" });
  const before = await scenario.evaluate((state) => state.snapshot());
  expect(before.sends).toBe(0);
  await checkAgain.click();
  await expect
    .poll(async () => (await scenario.evaluate((state) => state.snapshot())).failedChecks)
    .toBeGreaterThan(before.failedChecks);
  await expect(unreachable).toBeVisible();

  await scenario.evaluate((state) => state.restore());
  await checkAgain.click();
  await expect(unreachable).toHaveCount(0);
  await expect(page.locator("textarea").first()).toBeEnabled();
  await page.clock.runFor(30_000);
  // Recovery opens the composer; only the person sends the message again.
  expect((await scenario.evaluate((state) => state.snapshot())).sends).toBe(0);
  // assistant-ui rethrows the failed send it already shows in the thread; nothing else fails.
  expect(pageErrors).toEqual([expect.stringContaining("Your message was not sent")]);
});

test("opens the model provider settings and returns to the chat", async ({ page }) => {
  const pageErrors = collectPageErrors(page);
  const composer = await connect(page);

  await page.getByRole("button", { name: "Model providers" }).click();
  await expect(page.getByText("Built-in providers", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Organization custom providers", { exact: true })).toBeVisible();
  await expect(page.getByText("Stand-in Models").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Back to chat" }).click();
  await expect(composer).toBeEnabled({ timeout: 20_000 });
  expect(pageErrors).toEqual([]);
});

for (const mode of ["docked", "overlay"] as const) {
  test(`resizes the ${mode} rail and keeps its width across close and expand`, async ({ page }, testInfo) => {
    const pageErrors = collectPageErrors(page);
    await page.setViewportSize({ width: mode === "docked" ? 1440 : 1280, height: 900 });
    await connect(page);
    await page.getByRole("button", { name: "Minimize to rail" }).click();
    const rail = page.locator(`[data-chat-rail="${mode}"]`);
    const handle = page.getByRole("separator", { name: "Resize chat rail" });
    await expect(rail).toBeVisible();
    await expect(handle).toHaveAttribute("aria-valuenow", "540");
    const initial = (await rail.boundingBox())!;
    const app = page.locator(".standalone-chat__app");
    const appWidth = (await app.boundingBox())!.width;
    await page.mouse.move(initial.x + 5, initial.y + 200);
    await page.mouse.down();
    await page.mouse.move(initial.x - 135, initial.y + 200, { steps: 10 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-valuenow", "680");
    const resized = (await rail.boundingBox())!;
    expect(resized.x + resized.width).toBe(initial.x + initial.width);
    expect((await app.boundingBox())!.width).toBe(appWidth - (mode === "docked" ? 140 : 0));
    await page.screenshot({ path: testInfo.outputPath("rail.png") });

    await handle.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(handle).toHaveAttribute("aria-valuenow", "700");
    await page.keyboard.press("Shift+ArrowRight");
    await expect(handle).toHaveAttribute("aria-valuenow", "600");
    await page.keyboard.press("Home");
    await expect(handle).toHaveAttribute("aria-valuenow", "360");
    await expect(page.getByRole("button", { name: "Close chat rail" })).toBeInViewport();
    await page.keyboard.press("End");
    await expect(handle).toHaveAttribute("aria-valuenow", "900");
    await handle.dblclick();
    await expect(handle).toHaveAttribute("aria-valuenow", "540");
    await page.keyboard.press("ArrowLeft");
    await expect(handle).toHaveAttribute("aria-valuenow", "560");

    await page.getByRole("button", { name: "Close chat rail" }).click();
    await page.getByRole("button", { name: "Ask the assistant" }).click();
    await expect(handle).toHaveAttribute("aria-valuenow", "560");
    await page.getByRole("button", { name: "Expand", exact: true }).click();
    await page.getByRole("button", { name: "Minimize to rail" }).click();
    await expect(handle).toHaveAttribute("aria-valuenow", "560");
    expect(pageErrors).toEqual([]);
  });
}

for (const theme of ["main-sequence", "quartz-light"]) {
  test(`keeps the resized rail inside a phone viewport in ${theme}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await connect(page, `/?stand-in&theme=${theme}`);
    await page.getByRole("button", { name: "Minimize to rail" }).click();
    const handle = page.getByRole("separator", { name: "Resize chat rail" });
    await handle.focus();
    await page.keyboard.press("End");
    await expect(handle).toHaveAttribute("aria-valuenow", "900");
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(handle).toHaveAttribute("aria-valuenow", "365");
    await expect(page.getByRole("button", { name: "Close chat rail" })).toBeInViewport();
    await expect(page.getByPlaceholder("Write a message")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    await page.screenshot({ path: testInfo.outputPath("phone.png") });
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(handle).toHaveAttribute("aria-valuenow", "900");
  });
}
