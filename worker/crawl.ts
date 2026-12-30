import type { CrawlResult, LinkResult } from "../lib/types";
import { isPublicIp, parsePublicUrl, UnsafeUrlError } from "../lib/safe-url";
import ipaddr from "ipaddr.js";

const USER_AGENT = "SnaglistBot/0.1 (on-demand website audit)";
const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 2_000_000;
const MAX_TEXT_BYTES = 100_000;
const PAGE_TIMEOUT_MS = 12_000;
const SMALL_TIMEOUT_MS = 6_000;
export const MAX_LINKS = 10;

export class CrawlError extends Error {}

type Fetch = typeof fetch;

/** Follows redirects by hand so that every hop is checked before it's requested. */
export class SafeFetcher {
  private hosts = new Map<string, Promise<void>>();

  constructor(private readonly fetchImpl: Fetch) {}

  private assertPublicHost(url: URL): Promise<void> {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (ipaddr.isValid(host)) return Promise.resolve(); // parsePublicUrl checked it
    let pending = this.hosts.get(host);
    if (!pending) {
      pending = this.resolve(host);
      this.hosts.set(host, pending);
    }
    return pending;
  }

  private async resolve(host: string): Promise<void> {
    const lookups = await Promise.all(
      (["A", "AAAA"] as const).map(async (type) => {
        const res = await this.fetchImpl(
          `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
          {
            headers: { accept: "application/dns-json" },
            signal: AbortSignal.timeout(SMALL_TIMEOUT_MS),
          },
        );
        if (!res.ok) throw new CrawlError("The site's address couldn't be looked up. Try again.");
        const body = (await res.json()) as { Answer?: { type: number; data: string }[] };
        return (body.Answer ?? []).filter((a) => a.type === 1 || a.type === 28).map((a) => a.data);
      }),
    );
    const addresses = lookups.flat();
    if (addresses.length === 0) {
      throw new CrawlError("No website was found at that address. Check the spelling.");
    }
    if (!addresses.every(isPublicIp)) {
      throw new UnsafeUrlError("That address isn't on the public internet, so it can't be checked.");
    }
  }

  async request(url: URL, method: "GET" | "HEAD", timeoutMs: number): Promise<Response> {
    await this.assertPublicHost(url);
    return this.fetchImpl(url.toString(), {
      method,
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,*/*;q=0.5" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async follow(start: URL, timeoutMs: number, maxRedirects = MAX_REDIRECTS) {
    let url = start;
    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      const startedAt = Date.now();
      const response = await this.request(url, "GET", timeoutMs);
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) {
        return { url, response, redirects, responseMs: Date.now() - startedAt };
      }
      await response.body?.cancel();
      url = parsePublicUrl(new URL(location, url).toString());
    }
    throw new CrawlError("The site redirects too many times.");
  }
}

async function readCapped(response: Response, maxBytes: number) {
  if (!response.body) return { text: "", truncated: false };
  const reader = response.body.getReader();
  const charset = /charset=["']?([\w-]+)/i.exec(response.headers.get("content-type") ?? "")?.[1];
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset ?? "utf-8");
  } catch {
    decoder = new TextDecoder();
  }
  let text = "";
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return { text: text + decoder.decode(), truncated: false };
    const room = maxBytes - bytes;
    if (value.byteLength > room) {
      text += decoder.decode(value.subarray(0, room));
      await reader.cancel();
      return { text, truncated: true };
    }
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
}

/** Reads a small text file such as robots.txt. Null when it isn't there. */
async function readTextFile(fetcher: SafeFetcher, url: URL): Promise<string | null> {
  try {
    const { response } = await fetcher.follow(url, SMALL_TIMEOUT_MS, 2);
    const type = response.headers.get("content-type") ?? "";
    // Many sites answer every unknown path with an HTML page and status 200.
    if (!response.ok || type.includes("text/html")) {
      await response.body?.cancel();
      return null;
    }
    return (await readCapped(response, MAX_TEXT_BYTES)).text;
  } catch {
    return null;
  }
}

export async function crawl(input: string, fetchImpl: Fetch): Promise<CrawlResult> {
  const requested = parsePublicUrl(input);
  const fetcher = new SafeFetcher(fetchImpl);
  const { url, response, redirects, responseMs } = await fetcher.follow(requested, PAGE_TIMEOUT_MS);

  if (response.status >= 400) {
    await response.body?.cancel();
    const blocked = [401, 403, 429, 503].includes(response.status);
    throw new CrawlError(
      blocked
        ? `The site refused the request (status ${response.status}). It may block automated visitors.`
        : `The page returned an error (status ${response.status}). Check the address.`,
    );
  }
  const type = response.headers.get("content-type") ?? "";
  if (!/text\/html|application\/xhtml\+xml/i.test(type)) {
    await response.body?.cancel();
    throw new CrawlError("That address isn't a web page. Enter the address of an HTML page.");
  }

  const [{ text: html, truncated }, robotsTxt] = await Promise.all([
    readCapped(response, MAX_HTML_BYTES),
    readTextFile(fetcher, new URL("/robots.txt", url)),
  ]);
  const hasSitemap =
    /^\s*sitemap:\s*\S+/im.test(robotsTxt ?? "") ||
    (await readTextFile(fetcher, new URL("/sitemap.xml", url))) !== null;

  return {
    requestedUrl: requested.toString(),
    finalUrl: url.toString(),
    status: response.status,
    responseMs,
    redirects,
    html,
    truncated,
    robotsHeader: response.headers.get("x-robots-tag"),
    hasRobotsTxt: robotsTxt !== null,
    robotsTxt,
    hasSitemap,
  };
}

/** Only statuses that clearly mean "gone" count. 403 or 429 often just means "no bots". */
const isBroken = (status: number) => status === 404 || status === 410 || (status >= 500 && status !== 503);

export async function checkLinks(urls: string[], fetchImpl: Fetch): Promise<LinkResult[]> {
  const fetcher = new SafeFetcher(fetchImpl);
  return Promise.all(
    urls.slice(0, MAX_LINKS).map(async (link): Promise<LinkResult> => {
      try {
        const url = parsePublicUrl(link);
        let response = await fetcher.request(url, "HEAD", SMALL_TIMEOUT_MS);
        // Some servers answer HEAD wrongly, so confirm any error with GET.
        if (response.status >= 400) {
          response = await fetcher.request(url, "GET", SMALL_TIMEOUT_MS);
          await response.body?.cancel();
        }
        return { url: link, status: response.status, broken: isBroken(response.status) };
      } catch {
        return { url: link, status: null, broken: false }; // Unknown, so don't report it
      }
    }),
  );
}
