import { afterEach, describe, expect, it, vi } from "vitest";
import { blocksEveryone, readPage, runChecks } from "../lib/checks";
import { ruleSummary, summarize } from "../lib/summary";
import type { LinkResult } from "../lib/types";
import { checkLinks, crawl } from "../worker/crawl";
import { fakeInternet } from "./fake-site";

async function audit(url: string) {
  const { fetchImpl } = fakeInternet();
  const result = await crawl(url, fetchImpl);
  const page = readPage(result.html, result.finalUrl);
  const links: LinkResult[] = await checkLinks(page.links, fetchImpl);
  return { result, page, links, checks: runChecks(page, result, links) };
}
const statuses = (checks: { id: string; status: string }[]) => Object.fromEntries(checks.map((c) => [c.id, c.status]));

describe("checks", () => {
  it("passes a healthy page", async () => {
    const { checks } = await audit("good.example");
    expect(checks).toHaveLength(15);
    expect(checks.filter((c) => c.status !== "pass")).toEqual([]);
  });

  it("finds the problems on a poor page", async () => {
    const { checks, page } = await audit("bakery.example");
    expect(statuses(checks)).toEqual({
      indexing: "pass", https: "pass", title: "warn", links: "fail", viewport: "fail", h1: "warn",
      description: "fail", speed: "pass", alt: "fail", content: "warn", headings: "warn", social: "warn",
      canonical: "warn", sitemap: "warn", lang: "warn",
    });
    expect(page.text).not.toContain("should not be counted");
    expect(checks.find((c) => c.id === "alt")?.finding).toBe("2 of 3 images have no alt attribute.");
    expect(checks.find((c) => c.id === "links")?.evidence).toEqual(["https://bakery.example/gone (status 404)"]);
  });

  it("notices noindex in the page and in the header", async () => {
    const { page, result, links } = await audit("good.example");
    expect(statuses(runChecks({ ...page, robotsMeta: "noindex, follow" }, result, links)).indexing).toBe("fail");
    expect(statuses(runChecks(page, { ...result, robotsHeader: "noindex" }, links)).indexing).toBe("fail");
  });

  it("ignores a title inside an inline SVG", () => {
    expect(readPage("<body><svg><title>Logo</title></svg></body>", "https://a.example/").title).toBeNull();
  });
});

it("reads robots.txt groups", () => {
  expect(blocksEveryone("User-agent: *\nDisallow: /")).toBe(true);
  expect(blocksEveryone("User-agent: a\nUser-agent: *\nDisallow: / # all")).toBe(true);
  expect(blocksEveryone("User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin")).toBe(false);
  expect(blocksEveryone("User-agent: *\nDisallow:")).toBe(false);
  expect(blocksEveryone(null)).toBe(false);
});

describe("summary", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const reply = (output: unknown, stop_reason = "end_turn") =>
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason, stop_sequence: null,
      content: [{ type: "text", text: JSON.stringify(output) }], usage: { input_tokens: 1, output_tokens: 1 },
    })));
  const fix = (checkId: string) => ({ checkId, title: "T", why: "W", how: "H" });

  it("puts failures with the most weight first", async () => {
    const { checks } = await audit("bakery.example");
    expect(ruleSummary(checks).fixes.map((f) => f.checkId)).toEqual(["links", "viewport", "description"]);
  });

  it("keeps only fixes for problems that were really found", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    reply({ overview: "O", fixes: [fix("links"), fix("https"), fix("made-up"), fix("links"), fix("title")] });
    const { page, checks } = await audit("bakery.example");
    const summary = await summarize("https://bakery.example/", page, checks);
    expect(summary.source).toBe("ai");
    expect(summary.fixes.map((f) => f.checkId)).toEqual(["links", "title"]);
  });

  it("falls back when the answer is cut off", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    reply({ overview: "O", fixes: [fix("links")] }, "max_tokens");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { page, checks } = await audit("bakery.example");
    expect((await summarize("https://bakery.example/", page, checks)).source).toBe("rules");
  });
});
