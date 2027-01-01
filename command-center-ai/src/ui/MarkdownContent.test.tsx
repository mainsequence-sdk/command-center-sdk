import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MarkdownContent } from "./MarkdownContent.js";

describe("MarkdownContent", () => {
  it("renders partial Unicode in a streamed message and preserves complete characters", () => {
    const render = (content: string) => renderToStaticMarkup(<MarkdownContent content={content} />);
    expect(render("Start \uD83D")).toContain("Start \uFFFD");
    expect(render("Start \uD83D\uDE80")).toContain("Start 🚀");
    expect(render("Left \uDC00\uDC01 right")).toContain("Left \uFFFD\uFFFD right");
  });

  it("retains safe formatting and sanitizes raw HTML after character repair", () => {
    const html = renderToStaticMarkup(
      <MarkdownContent content={'<strong title="ok" onclick="ignored">ok\uD800</strong><script>hidden</script>'} />,
    );
    expect(html).toContain("<strong");
    expect(html).toContain("ok\uFFFD</strong>");
    expect(html).not.toMatch(/onclick|<script|hidden/i);
  });
});
