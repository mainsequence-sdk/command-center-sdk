// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";

import { classifyGuideClick, guideStartIndex, guideStepWords, resolveGuideElement } from "./engine.js";
import type { GuideElement, GuidePath } from "./types.js";

function page(html: string) {
  document.body.innerHTML = html;
}

function anchor(name: string) {
  return document.querySelector<HTMLElement>(`[data-onboarding-anchor="${name}"]`)!;
}

const text = (name: string) => ({ noteKey: `notes.${name}`, explanationKey: `explanations.${name}` });
const menu: GuideElement = { anchors: ["menu"], ...text("menu") };
const settings: GuideElement = { anchors: ["settings"], ...text("settings") };
const form: GuideElement = {
  anchors: ["form-name"],
  ...text("formName"),
  next: true,
  allowWithin: ["form"],
};
const create: GuideElement = { anchors: ["form-create"], ...text("create"), allowWithin: ["form"] };

afterEach(() => {
  document.body.innerHTML = "";
});

describe("resolveGuideElement", () => {
  it("finds the anchors, else the fallback, else what reveals them, else nothing", () => {
    const element: GuideElement = {
      ...settings,
      fallback: { anchors: ["content"], ...text("content") },
      reveal: { anchors: ["group"], ...text("group") },
    };

    page(`<div data-onboarding-anchor="group"></div>`);
    expect(resolveGuideElement(document, element)).toMatchObject({ kind: "reveal", noteKey: "notes.group" });

    page(`<div data-onboarding-anchor="content"></div><div data-onboarding-anchor="group"></div>`);
    expect(resolveGuideElement(document, element)).toMatchObject({ kind: "fallback", noteKey: "notes.content" });

    page(`<div data-onboarding-anchor="settings"></div>`);
    expect(resolveGuideElement(document, element)).toMatchObject({ kind: "target", noteKey: "notes.settings" });

    page("");
    expect(resolveGuideElement(document, element)).toMatchObject({ kind: "missing", anchors: [] });
  });

  it("shows the way from the nearest earlier step on the page to an element reached from the list", () => {
    page(`<button data-onboarding-anchor="menu"></button>`);

    expect(resolveGuideElement(document, settings, [menu])).toMatchObject({
      kind: "way",
      noteKey: "notes.settings",
      wayNoteKey: "notes.menu",
    });
  });

  it("says the words of the branch the element is in", () => {
    const element: GuideElement = { ...form, branches: { gcp: text("formNameGcp") } };

    page(`<form data-onboarding-branch="gcp"><input data-onboarding-anchor="form-name" /></form>`);

    expect(guideStepWords(document, element).noteKey).toBe("notes.formNameGcp");
  });
});

describe("guideStartIndex", () => {
  const path: GuidePath = { elements: [menu, settings, form, create] };

  it("starts past every element that leads elsewhere when a later one is on the page", () => {
    page(`<button data-onboarding-anchor="menu"></button><form data-onboarding-anchor="form"><input data-onboarding-anchor="form-name" /></form>`);

    expect(guideStartIndex(document, path)).toBe(2);
  });

  it("starts at the first element when nothing later is on the page", () => {
    page(`<button data-onboarding-anchor="menu"></button>`);

    expect(guideStartIndex(document, path)).toBe(0);
  });

  it("does not count an element on every page as a screen reached", () => {
    page(`<button data-onboarding-anchor="menu"></button><div data-onboarding-anchor="header"></div>`);

    expect(
      guideStartIndex(document, { elements: [menu, { anchors: ["header"], ...text("header"), onEveryPage: true }] }),
    ).toBe(0);
  });
});

describe("classifyGuideClick", () => {
  it("advances on the highlighted element and pauses anywhere else", () => {
    page(`<button data-onboarding-anchor="menu">Menu</button><button id="other">Other</button>`);

    expect(classifyGuideClick(document, menu, anchor("menu"))).toBe("advance");
    expect(classifyGuideClick(document, menu, document.getElementById("other")!)).toBe("pause");
  });

  it("ignores clicks on the guide's own controls and in an SDK picker's popup", () => {
    page(`<div data-onboarding-ui="guide"><button id="close"></button></div><div data-resource-picker-popup="list"><button id="option"></button></div>`);

    expect(classifyGuideClick(document, menu, document.getElementById("close")!)).toBe("ignore");
    expect(classifyGuideClick(document, menu, document.getElementById("option")!)).toBe("ignore");
  });

  it("goes on with Next on a part of a form, and lets the form be filled in", () => {
    page(`<form data-onboarding-anchor="form"><input data-onboarding-anchor="form-name" /><select id="size"></select></form>`);

    expect(classifyGuideClick(document, form, anchor("form-name"))).toBe("ignore");
    expect(classifyGuideClick(document, form, document.getElementById("size")!)).toBe("ignore");
  });

  it("ends the guide on a fallback", () => {
    const element: GuideElement = { ...settings, fallback: { anchors: ["content"], ...text("content") } };

    page(`<div data-onboarding-anchor="content">Nothing to connect</div>`);

    expect(classifyGuideClick(document, element, anchor("content"))).toBe("finish");
  });
});
