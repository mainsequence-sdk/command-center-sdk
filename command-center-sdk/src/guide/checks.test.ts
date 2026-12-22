import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  countGuideSentences,
  findDeclaredGuideAnchors,
  listGuidePathAnchors,
  tutorialWordingProblems,
} from "./checks.js";
import { createTutorialPathResolver, listTutorialPaths } from "./definitions.js";
import type { TutorialDefinition } from "./types.js";

const text = (name: string) => ({ noteKey: `notes.${name}`, explanationKey: `explanations.${name}` });

const tutorials: TutorialDefinition[] = [
  {
    key: "metatables",
    titleKey: "tutorials.metatables.title",
    steps: [
      {
        key: "explore_tables",
        scope: "user",
        copy: { titleKey: "t", valueKey: "v", unlockKeys: ["a", "b"] },
        path: { elements: [{ anchors: ["tables-list"], ...text("tables"), fallback: { anchors: ["empty"], ...text("empty") } }] },
        question: {
          questionKey: "q",
          answers: { own: { labelKey: "own", path: { elements: [{ anchors: ["import"], ...text("import"), allowWithin: ["form"] }] } } },
        },
      },
    ],
  },
];

describe("tutorial definitions", () => {
  it("resolve a step's own path and each answer's", () => {
    const resolve = createTutorialPathResolver(tutorials);

    expect(resolve("explore_tables")?.elements[0]?.anchors).toEqual(["tables-list"]);
    expect(resolve("explore_tables", "own")?.elements[0]?.anchors).toEqual(["import"]);
    expect(resolve("explore_tables", "other")).toBeNull();
    expect(resolve("unknown")).toBeNull();
  });

  it("list every anchor the paths name", () => {
    expect(listGuidePathAnchors(listTutorialPaths(tutorials)).sort()).toEqual(["empty", "form", "import", "tables-list"]);
  });
});

describe("findDeclaredGuideAnchors", () => {
  it("reads the attribute, the guideAnchor prop and onboardingAnchor fields", () => {
    const source = [
      `<div data-onboarding-anchor="tables-list" />`,
      `<ResourceListPage guideAnchor="import" />`,
      `const app = { onboardingAnchor: "empty" };`,
      `<Rail itemOnboardingAnchor={"form"} />`,
    ].join("\n");

    expect(findDeclaredGuideAnchors(source).sort()).toEqual(["empty", "form", "import", "tables-list"]);
  });
});

describe("wording rules", () => {
  it("count sentences that start with an uppercase letter", () => {
    expect(countGuideSentences("One. Two! Three? four")).toBe(3);
    expect(countGuideSentences("")).toBe(0);
  });

  it("report a long value, the wrong number of unlocks and a long explanation", () => {
    expect(
      tutorialWordingProblems({
        steps: { good: { value: "One. Two.", unlocks: ["a", "b"] }, bad: { value: "A. B. C.", unlocks: ["a"] } },
        explanations: { long: { title: "x".repeat(41), body: "One." } },
      }),
    ).toEqual([
      "bad: the value has more than two sentences.",
      "bad: it unlocks 1 things, not two or three.",
      "long: the explanation's title is longer than 40 characters.",
    ]);
  });
});

describe("the guide's stylesheet", () => {
  it("gives the panel no clicks and its controls their own, so a click through it reaches the page", () => {
    const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`);
      return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
    };

    expect(rule(".cc-guide-panel")).toContain("pointer-events: none;");
    expect(rule(".cc-guide-steps")).toContain("pointer-events: auto;");
    expect(
      rule(".cc-guide-panel__close,\n.cc-guide-panel__next,\n.cc-guide-steps-toggle,\n.cc-guide-steps__step"),
    ).toContain("pointer-events: auto;");
  });
});
