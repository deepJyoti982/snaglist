import "server-only";
import type { CrawlResult, LinkResult } from "./types";

/** An error whose message is safe to show to the visitor. */
export class AuditError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function callWorker<T>(path: string, body: unknown): Promise<T> {
  const { CRAWLER_URL, CRAWLER_SECRET } = process.env;
  if (!CRAWLER_URL || !CRAWLER_SECRET) throw new Error("Set CRAWLER_URL and CRAWLER_SECRET.");

  const response = await fetch(new URL(path, CRAWLER_URL), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${CRAWLER_SECRET}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  if (response.status === 422 || response.status === 429) {
    const { error } = (await response.json()) as { error: string };
    throw new AuditError(error, response.status);
  }
  if (!response.ok) throw new Error(`The crawler answered ${path} with status ${response.status}.`);
  return (await response.json()) as T;
}

export const crawlPage = (url: string, client: string) =>
  callWorker<CrawlResult>("/crawl", { url, client });

export const testLinks = async (urls: string[]): Promise<LinkResult[]> => {
  if (!urls.length) return [];
  try {
    return (await callWorker<{ links: LinkResult[] }>("/links", { urls })).links;
  } catch (error) {
    console.error("Link check failed:", error);
    return []; // The rest of the report is still useful
  }
};
