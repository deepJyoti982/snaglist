import { describe, expect, it } from "vitest";
import { handle } from "../worker/index";
import { fakeInternet } from "./fake-site";

const env = (allowed = true) => ({
  WORKER_SECRET: "s3cret",
  AUDIT_LIMITER: { limit: async () => ({ success: allowed }) },
});

async function post(path: string, body: unknown, { secret = "s3cret", allowed = true } = {}) {
  const net = fakeInternet();
  const request = new Request(`https://worker.example${path}`, {
    method: "POST", headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify(body),
  });
  const response = await handle(request, env(allowed), net.fetchImpl);
  return { status: response.status, body: (await response.json()) as any, requested: net.requested };
}

describe("worker", () => {
  it("needs the shared secret", async () => {
    const r = await post("/crawl", { url: "bakery.example" }, { secret: "wrong" });
    expect(r.status).toBe(401);
    expect(r.requested).toEqual([]);
  });

  it("limits visitors", async () => {
    expect((await post("/crawl", { url: "bakery.example" }, { allowed: false })).status).toBe(429);
  });

  it("returns the page", async () => {
    const r = await post("/crawl", { url: "bakery.example" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ finalUrl: "https://bakery.example/", redirects: 0, hasSitemap: false, truncated: false });
  });

  it.each(["private.example", "mixed.example"])("never requests %s, which resolves to a private address", async (url) => {
    const r = await post("/crawl", { url });
    expect(r.status).toBe(422);
    expect(r.requested).toEqual([]);
  });

  it.each(["https://sneaky.example/", "https://sneaky.example/dns"])("doesn't follow %s to a private address", async (url) => {
    const r = await post("/crawl", { url });
    expect(r.status).toBe(422);
    expect(r.requested).toEqual([url]);
  });

  it("stops at a redirect loop", async () => {
    expect((await post("/crawl", { url: "bakery.example/loop" })).body.error).toMatch(/redirects too many/);
  });

  it("caps very large pages", async () => {
    const r = await post("/crawl", { url: "bakery.example/huge" });
    expect(r.body.truncated).toBe(true);
    expect(r.body.html).toHaveLength(2_000_000);
  });

  it.each([
    ["bakery.example/file.pdf", /isn't a web page/],
    ["bakery.example/bots", /block automated/],
    ["bakery.example/missing", /status 404/],
    ["nowhere.example", /No website was found/],
  ])("explains why %s failed", async (url, message) => {
    const r = await post("/crawl", { url });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatch(message);
  });

  it("finds broken links and leaves unknown ones alone", async () => {
    const r = await post("/links", {
      urls: ["https://bakery.example/menu", "https://bakery.example/gone", "https://bakery.example/bots", "http://10.0.0.1/"],
    });
    expect(r.body.links.map((l: any) => [l.status, l.broken])).toEqual([[200, false], [404, true], [403, false], [null, false]]);
  });
});
