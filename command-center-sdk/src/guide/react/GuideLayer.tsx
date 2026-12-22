import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { X } from "lucide-react";
import { createPortal } from "react-dom";

import { useSdkTranslation } from "../../localization/react.js";
import {
  classifyGuideClick,
  guideAnchorAttribute,
  guideBranchAttribute,
  resolveGuideElement,
  type ResolvedGuideElement,
} from "../engine.js";
import {
  guidePanelWidth,
  placeGuidePanel,
  unionGuideRect,
  type GuidePanelPlacement,
  type GuideRect,
} from "../placement.js";
import type { TutorialGuidePathResolver, TutorialGuideStore } from "../store.js";
import type { GuidePath } from "../types.js";
import { GuideStepList } from "./GuideStepList.js";
import { useTutorialGuide, type TranslateGuideText } from "./use-tutorial-guide.js";

interface GuideLayout {
  rings: GuideRect[];
  /** Beside the highlights; at the bottom of the screen while nothing highlighted is visible. */
  panel: GuidePanelPlacement;
}

const ringPadding = 4;
/** The panel's height before it has rendered once. */
const estimatedPanelHeight = 180;

function wayNoteKeyOf(resolved: ResolvedGuideElement) {
  return resolved.kind === "way" ? resolved.wayNoteKey : "";
}

function sameResolved(left: ResolvedGuideElement, right: ResolvedGuideElement) {
  return (
    left.kind === right.kind &&
    left.noteKey === right.noteKey &&
    wayNoteKeyOf(left) === wayNoteKeyOf(right) &&
    left.anchors.length === right.anchors.length &&
    left.anchors.every((anchor, index) => anchor === right.anchors[index])
  );
}

function sameLayout(left: GuideLayout | null, right: GuideLayout) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function visibleRects(anchors: HTMLElement[]): GuideRect[] {
  return anchors
    .map((anchor) => anchor.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0)
    .map(({ top, left, width, height }) => ({ top, left, width, height }));
}

function measure(resolved: ResolvedGuideElement, panelHeight: number): GuideLayout {
  const rings = visibleRects(resolved.anchors).map((rect) => ({
    top: rect.top - ringPadding,
    left: rect.left - ringPadding,
    width: rect.width + ringPadding * 2,
    height: rect.height + ringPadding * 2,
  }));

  return {
    rings,
    // The panel keeps clear of every highlighted element, ring included.
    panel: placeGuidePanel(
      unionGuideRect(rings),
      { width: guidePanelWidth, height: panelHeight },
      { width: window.innerWidth, height: window.innerHeight },
    ),
  };
}

/** Opens the page of a step chosen in a list of steps that is not on the page, once. */
function OpenStepPage({ route, navigate }: { route: string; navigate: (route: string) => void }) {
  const opened = useRef(false);

  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      navigate(route);
    }
  }, [navigate, route]);

  return null;
}

interface RunningGuideProps {
  store: TutorialGuideStore;
  path: GuidePath;
  index: number;
  jumped: boolean;
  translate: TranslateGuideText;
  navigate?: (route: string) => void;
}

function RunningGuide({ store, path, index, jumped, translate, navigate }: RunningGuideProps) {
  const { t } = useSdkTranslation();
  const advance = useTutorialGuide(store, (state) => state.advance);
  const jump = useTutorialGuide(store, (state) => state.jump);
  const pause = useTutorialGuide(store, (state) => state.pause);
  const stop = useTutorialGuide(store, (state) => state.stop);
  const stepsOpen = useTutorialGuide(store, (state) => state.stepsOpen);
  const element = path.elements[index]!;
  // Chosen in a list of steps and not on the page: its own page is opened, when it has one.
  const [opensPage] = useState(
    () => jumped && Boolean(element.route) && resolveGuideElement(document, element).kind === "missing",
  );
  // Reached from the list without a page of its own: the way to it, until it has been on the page
  // once.
  const earlier = useMemo(
    () => (jumped && !element.route ? path.elements.slice(0, index) : []),
    [jumped, path, index, element.route],
  );
  const arrivedRef = useRef(false);
  const [resolved, setResolved] = useState<ResolvedGuideElement>(() =>
    resolveGuideElement(document, element, earlier),
  );
  const [layout, setLayout] = useState<GuideLayout | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const noteRef = useRef<HTMLDivElement | null>(null);
  const resolvedRef = useRef(resolved);
  const frameRef = useRef(0);

  // Follow the page: the element may appear later (a menu opens, a dialog renders, a group
  // unfolds), move, or go away. Once seen, an element that goes away without its click pauses
  // the guide, so it never waits on something the person can no longer click.
  useEffect(() => {
    let seen = false;
    let scrolledTo: HTMLElement | null = null;

    function scheduleMeasure() {
      if (frameRef.current) {
        return;
      }

      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = 0;
        const next = measure(resolvedRef.current, noteRef.current?.offsetHeight || estimatedPanelHeight);
        setLayout((current) => (sameLayout(current, next) ? current : next));
      });
    }

    function resolve() {
      const next = resolveGuideElement(document, element, arrivedRef.current ? [] : earlier);

      if (next.kind === "target" || next.kind === "fallback") {
        arrivedRef.current = true;
      }

      if (next.kind === "missing") {
        if (seen) {
          pause();
          return;
        }
      } else {
        seen = true;
        const first = next.anchors[0];

        // Brings the highlight into view within the current screen; it never changes the screen.
        if (first && first !== scrolledTo) {
          scrolledTo = first;
          first.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        }
      }

      if (!sameResolved(resolvedRef.current, next)) {
        resolvedRef.current = next;
        setResolved(next);
      }

      scheduleMeasure();
    }

    resolve();

    const observer = new MutationObserver((records) => {
      const layer = layerRef.current;

      if (layer && records.every((record) => layer.contains(record.target))) {
        return;
      }

      resolve();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      // The branch changes the words, as when another option is chosen in a form.
      attributeFilter: [guideAnchorAttribute, guideBranchAttribute, "style", "class", "hidden", "open"],
    });
    window.addEventListener("scroll", scheduleMeasure, true);
    window.addEventListener("resize", scheduleMeasure);
    // The panel grows and shrinks with the list of steps; it is placed again for its new height.
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleMeasure);

    if (noteRef.current) {
      resizeObserver?.observe(noteRef.current);
    }

    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("scroll", scheduleMeasure, true);
      window.removeEventListener("resize", scheduleMeasure);

      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
    };
  }, [earlier, element, pause]);

  // The click the guide waits for, or one somewhere else. Captured before the page handles it,
  // while what was clicked is still on the page.
  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!(event.target instanceof Node)) {
        return;
      }

      const click = classifyGuideClick(document, element, event.target, arrivedRef.current ? [] : earlier);

      if (click === "advance") {
        advance();
      } else if (click === "finish") {
        stop();
      } else if (click === "pause") {
        pause();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        stop();
      }
    }

    document.addEventListener("click", handleClick, true);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [advance, earlier, element, pause, stop]);

  // The panel's height is known once it renders, and changes when the list opens or closes.
  useLayoutEffect(() => {
    const next = measure(resolved, noteRef.current?.offsetHeight || estimatedPanelHeight);
    setLayout((current) => (sameLayout(current, next) ? current : next));
  }, [resolved, stepsOpen]);

  // Before the first measure the panel waits, unseen, where it will be measured.
  const panel = layout?.panel;
  const panelStyle: CSSProperties = panel
    ? { top: panel.top, left: panel.left, width: panel.width }
    : { top: 0, left: 0, width: guidePanelWidth, visibility: "hidden" };
  // Which anchors the panel points at, for tests and for inspecting the page.
  const highlighted = resolved.anchors.map((anchor) => anchor.getAttribute(guideAnchorAttribute) ?? "").join(" ");

  return createPortal(
    <div ref={layerRef} data-onboarding-ui="guide">
      {opensPage && navigate && element.route ? <OpenStepPage route={element.route} navigate={navigate} /> : null}
      {layout?.rings.map((ring, ringIndex) => (
        <div key={ringIndex} aria-hidden="true" className="cc-guide-ring" style={ring} />
      ))}
      {/* Takes no clicks but its controls': the close control, the list of steps and Next. A click
          through it reaches the page, where the guide reads it as on the path or off it. */}
      <div
        ref={noteRef}
        role="status"
        aria-live="polite"
        data-onboarding-note={highlighted}
        data-onboarding-note-kind={resolved.kind}
        data-onboarding-panel-docked={panel?.docked ? "" : undefined}
        className="cc-guide-panel"
        style={panelStyle}
      >
        <div className="cc-guide-panel__header">
          <div className="cc-guide-panel__step-of">
            {t("guideStepOf", { current: index + 1, total: path.elements.length })}
          </div>
          <button
            type="button"
            className="cc-guide-panel__close"
            aria-label={t("guideClose")}
            title={t("guideClose")}
            onClick={stop}
          >
            <X />
          </button>
        </div>
        <div className="cc-guide-panel__instruction" data-onboarding-instruction>
          {translate(resolved.noteKey)}
        </div>
        {resolved.kind === "way" ? (
          <div className="cc-guide-panel__way" data-onboarding-way>
            {t("guideWayFirst", { instruction: translate(resolved.wayNoteKey) })}
          </div>
        ) : null}
        <GuideStepList store={store} path={path} currentIndex={index} onSelect={jump} translate={translate} />
        <div className="cc-guide-panel__explanation" data-onboarding-explanation>
          <div className="cc-guide-panel__explanation-title">{translate(`${resolved.explanationKey}.title`)}</div>
          <p className="cc-guide-panel__explanation-body">{translate(`${resolved.explanationKey}.body`)}</p>
        </div>
        {/* On the way to a part of a form, Next waits until that part is on the page. */}
        {element.next && resolved.kind !== "way" ? (
          <div className="cc-guide-panel__actions">
            <button type="button" className="cc-guide-panel__next" data-onboarding-next onClick={advance}>
              {t("guideNext")}
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export interface GuideLayerProps {
  store: TutorialGuideStore;
  /** The same resolver the store was created with. */
  resolvePath: TutorialGuidePathResolver;
  /** The application's own words for the paths' keys. */
  translate: TranslateGuideText;
  /**
   * Opens a page of the application. Called once, when an element chosen in a list of steps is
   * not on the page and has a `route`: open it unless it is already open. Without it the guide
   * never changes the page.
   */
  navigate?: (route: string) => void;
  /** The signed-in person, whose list of steps and minimized card are remembered. */
  userUid?: string;
}

/**
 * The guided walkthrough. It highlights one element of the step's path at a time with a panel
 * beside it, the instruction and what the person finds there, and waits for the person to click that
 * element, or Next for a part of a form to fill in or read. The panel can list every step of the
 * path; a click on one moves the guide to it. The guide changes the page only for a step chosen in
 * a list that is not on the page and has a `route`. A click anywhere else pauses it (the step card
 * then offers Continue); the panel's close control and Escape end it. Mount it once; it renders
 * into `document.body`, above menus and dialogs. Unmounting it, as when the person signs out,
 * forgets their guide.
 */
export function GuideLayer({ store, resolvePath, translate, navigate, userUid = "" }: GuideLayerProps) {
  const guide = useTutorialGuide(store, (state) => state.guide);
  const reset = useTutorialGuide(store, (state) => state.reset);
  const bindCardUser = useTutorialGuide(store, (state) => state.bindCardUser);
  const path = guide ? resolvePath(guide.stepKey, guide.answer) : null;

  useEffect(() => reset, [reset]);

  // The person whose list of steps is remembered, also where no card has bound them yet.
  useEffect(() => {
    if (userUid) {
      bindCardUser(userUid);
    }
  }, [bindCardUser, userUid]);

  if (!guide || guide.status !== "running" || !path?.elements[guide.index] || typeof document === "undefined") {
    return null;
  }

  return (
    <RunningGuide
      key={`${guide.run}:${guide.index}`}
      store={store}
      path={path}
      index={guide.index}
      jumped={Boolean(guide.jumped)}
      translate={translate}
      navigate={navigate}
    />
  );
}
