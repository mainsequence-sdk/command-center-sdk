import { describe, expect, it } from "vitest";

import {
  guidePanelWidth,
  placeGuidePanel,
  unionGuideRect,
  type GuidePanelPlacement,
  type GuideRect,
  type GuideSize,
} from "./placement.js";

const panel: GuideSize = { width: guidePanelWidth, height: 220 };

function asRect(placement: GuidePanelPlacement, height = panel.height): GuideRect {
  return { top: placement.top, left: placement.left, width: placement.width, height };
}

function overlaps(a: GuideRect, b: GuideRect) {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

function inside(rect: GuideRect, viewport: GuideSize) {
  return (
    rect.left >= 0 &&
    rect.top >= 0 &&
    rect.left + rect.width <= viewport.width &&
    rect.top + rect.height <= viewport.height
  );
}

describe("placing the guide panel", () => {
  it("never covers the highlight and stays inside the viewport", () => {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 1024, height: 700 },
    ]) {
      for (const size of [
        { width: 36, height: 36 },
        { width: 120, height: 40 },
        { width: 240, height: 40 },
      ]) {
        for (let left = 0; left + size.width <= viewport.width; left += 37) {
          for (let top = 0; top + size.height <= viewport.height; top += 41) {
            const target = { top, left, ...size };
            const placement = placeGuidePanel(target, panel, viewport);
            const placed = asRect(placement);

            expect(overlaps(placed, target), JSON.stringify({ viewport, target, placement })).toBe(false);
            expect(inside(placed, viewport), JSON.stringify({ viewport, target, placement })).toBe(true);
          }
        }
      }
    }
  });

  it("takes the side with the most room", () => {
    const viewport = { width: 1440, height: 900 };

    // A menu entry at the left edge: the room is to its right.
    expect(placeGuidePanel({ top: 300, left: 20, width: 220, height: 36 }, panel, viewport).left).toBe(252);
    // The avatar in the top-right corner: the room is to its left.
    const avatar = { top: 10, left: 1390, width: 36, height: 36 };
    const besideAvatar = placeGuidePanel(avatar, panel, viewport);
    expect(besideAvatar.left + besideAvatar.width).toBeLessThanOrEqual(avatar.left);
    // A wide bar across the top: the room is below it.
    const bar = { top: 0, left: 0, width: 1440, height: 56 };
    expect(placeGuidePanel(bar, panel, viewport).top).toBeGreaterThanOrEqual(56);
  });

  it("stays inside the viewport beside a highlight as large as the screen, covering as little as it can", () => {
    const viewport = { width: 1280, height: 800 };
    const cards = { top: 40, left: 300, width: 940, height: 740 };
    const placement = placeGuidePanel(cards, panel, viewport);

    expect(inside(asRect(placement), viewport)).toBe(true);
    // The left column beside the cards is the corner it can mostly keep clear of them.
    expect(placement.left).toBe(12);
  });

  it("docks across the bottom of a phone-width screen, and at the top when the highlight is down there", () => {
    const viewport = { width: 390, height: 844 };
    const atTop = placeGuidePanel({ top: 10, left: 340, width: 36, height: 36 }, panel, viewport);

    expect(atTop).toEqual({ top: 844 - 220 - 12, left: 12, width: 366, docked: true });

    const atBottom = { top: 760, left: 20, width: 200, height: 40 };
    const docked = placeGuidePanel(atBottom, panel, viewport);

    expect(docked).toMatchObject({ top: 12, docked: true });
    expect(overlaps(asRect(docked), atBottom)).toBe(false);
  });

  it("waits at the bottom of the screen while nothing highlighted is visible", () => {
    const viewport = { width: 1440, height: 900 };
    const placement = placeGuidePanel(null, panel, viewport);

    expect(inside(asRect(placement), viewport)).toBe(true);
    expect(placement.left).toBe((1440 - guidePanelWidth) / 2);
  });

  it("keeps clear of every highlighted element together", () => {
    expect(
      unionGuideRect([
        { top: 100, left: 300, width: 400, height: 200 },
        { top: 320, left: 280, width: 420, height: 180 },
      ]),
    ).toEqual({ top: 100, left: 280, width: 420, height: 400 });
    expect(unionGuideRect([])).toBeNull();
  });
});
