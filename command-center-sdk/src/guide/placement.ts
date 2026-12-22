/** A rectangle in viewport pixels, as `getBoundingClientRect` gives it. */
export interface GuideRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface GuideSize {
  width: number;
  height: number;
}

export interface GuidePanelPlacement {
  top: number;
  left: number;
  width: number;
  /** Docked across the bottom (or top) of a phone-width screen. */
  docked: boolean;
}

/** The panel's width beside a highlight, within the 320-380 px the guide panel uses. */
export const guidePanelWidth = 360;
/** Below this width the screen is a phone's (the SDK's `sm` breakpoint), and the panel docks. */
export const guidePhoneWidth = 640;
const gap = 12;
const margin = 12;

type Side = "right" | "left" | "below" | "above";

function overlapArea(a: GuideRect, b: GuideRect) {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);

  return width > 0 && height > 0 ? width * height : 0;
}

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(value, Math.max(low, high)));
}

/** The smallest rectangle around every highlighted element. */
export function unionGuideRect(rects: GuideRect[]): GuideRect | null {
  if (rects.length === 0) {
    return null;
  }

  const top = Math.min(...rects.map((rect) => rect.top));
  const left = Math.min(...rects.map((rect) => rect.left));
  const bottom = Math.max(...rects.map((rect) => rect.top + rect.height));
  const right = Math.max(...rects.map((rect) => rect.left + rect.width));

  return { top, left, width: right - left, height: bottom - top };
}

/**
 * Where the guide panel goes. Beside the highlight on the side with the most room where the
 * panel fits, never over it, always inside the viewport. On a phone-width screen it docks across
 * the bottom, or the top when the highlight is at the bottom. When no side has room (a highlight
 * about as large as the screen), it takes the corner that covers the least of it. Without a
 * visible highlight it waits at the bottom of the screen.
 */
export function placeGuidePanel(
  target: GuideRect | null,
  panel: GuideSize,
  viewport: GuideSize,
): GuidePanelPlacement {
  const maxWidth = Math.max(0, viewport.width - margin * 2);

  if (viewport.width < guidePhoneWidth) {
    const bottom = { top: Math.max(margin, viewport.height - panel.height - margin), left: margin, width: maxWidth };
    const covers = target && overlapArea({ ...bottom, height: panel.height }, target) > 0;

    return { ...(covers ? { ...bottom, top: margin } : bottom), docked: true };
  }

  const width = Math.min(panel.width, maxWidth);
  const height = panel.height;

  if (!target) {
    return {
      top: Math.max(margin, viewport.height - height - margin * 2),
      left: Math.max(margin, (viewport.width - width) / 2),
      width,
      docked: false,
    };
  }

  const right = target.left + target.width;
  const bottom = target.top + target.height;
  const room: Record<Side, number> = {
    right: viewport.width - margin - (right + gap),
    left: target.left - gap - margin,
    below: viewport.height - margin - (bottom + gap),
    above: target.top - gap - margin,
  };
  const fits: Record<Side, boolean> = {
    right: room.right >= width && viewport.height - margin * 2 >= height,
    left: room.left >= width && viewport.height - margin * 2 >= height,
    below: room.below >= height && maxWidth >= width,
    above: room.above >= height && maxWidth >= width,
  };
  // Room as free area on that side of the highlight, so sides compare fairly.
  const area: Record<Side, number> = {
    right: room.right * viewport.height,
    left: room.left * viewport.height,
    below: room.below * viewport.width,
    above: room.above * viewport.width,
  };
  const side = (["right", "left", "below", "above"] as const)
    .filter((candidate) => fits[candidate])
    .sort((first, second) => area[second] - area[first])[0];
  const centeredTop = clamp(target.top + target.height / 2 - height / 2, margin, viewport.height - height - margin);
  const centeredLeft = clamp(target.left + target.width / 2 - width / 2, margin, viewport.width - width - margin);

  switch (side) {
    case "right":
      return { top: centeredTop, left: right + gap, width, docked: false };
    case "left":
      return { top: centeredTop, left: target.left - gap - width, width, docked: false };
    case "below":
      return { top: bottom + gap, left: centeredLeft, width, docked: false };
    case "above":
      return { top: target.top - gap - height, left: centeredLeft, width, docked: false };
    default: {
      const corners = [
        { top: margin, left: margin },
        { top: margin, left: viewport.width - width - margin },
        { top: viewport.height - height - margin, left: margin },
        { top: viewport.height - height - margin, left: viewport.width - width - margin },
      ].map((corner) => ({
        top: Math.max(margin, corner.top),
        left: Math.max(margin, corner.left),
      }));
      const least = corners.sort(
        (first, second) =>
          overlapArea({ ...first, width, height }, target) - overlapArea({ ...second, width, height }, target),
      )[0]!;

      return { ...least, width, docked: false };
    }
  }
}
