import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import GovernanceProposalPreview, { previewLink } from "../components/GovernanceProposalPreview";

test("governance preview renders formatted Markdown without external media or executable markup", () => {
  const html = renderToStaticMarkup(createElement(GovernanceProposalPreview, {
    title: "Rewards <script>alert(1)</script>",
    source: "Loaded Gist content",
    markdown: "# Summary\n\n**Approve rewards**\n\n| Member | Amount |\n| --- | --- |\n| Alice | 10 |\n\n[Reference](https://example.com/proposal)\n\n[Bad](javascript:alert%281%29)\n\n![tracking](https://evil.example/pixel)\n\n<script>alert(1)</script>\n<iframe src='https://evil.example'></iframe>",
  }));
  assert.match(html, /<h1>Summary<\/h1>/);
  assert.match(html, /<table>/);
  assert.match(html, /<strong>Approve rewards<\/strong>/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.ok(!html.includes("<script"));
  assert.ok(!html.includes("<iframe"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("evil.example"));
  assert.ok(!html.includes('href="javascript:'));
  assert.match(html, /Draft preview/);
  assert.match(html, /Loaded Gist content/);
});

test("preview links reject executable, relative and credential-bearing URLs", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,test", "//example.com", "/claim", "https://user:pass@example.com"])
    assert.equal(previewLink(url), "");
  assert.equal(previewLink("https://example.com/proposal"), "https://example.com/proposal");
});
