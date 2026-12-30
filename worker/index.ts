import { checkLinks, crawl, CrawlError } from "./crawl";
import { UnsafeUrlError } from "../lib/safe-url";

export type Env = {
  WORKER_SECRET: string;
  AUDIT_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
};

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Compares hashes so that the time taken doesn't reveal how much of the secret matched. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

export async function handle(request: Request, env: Env, fetchImpl: typeof fetch): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (request.method === "GET" && pathname === "/health") return json({ ok: true });
  if (request.method !== "POST") return json({ error: "Not found." }, 404);

  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!env.WORKER_SECRET || !(await sameSecret(given, env.WORKER_SECRET))) {
    return json({ error: "Not authorized." }, 401);
  }

  try {
    const body = (await request.json()) as { url?: unknown; urls?: unknown; client?: unknown };

    if (pathname === "/crawl" && typeof body.url === "string") {
      const key = typeof body.client === "string" ? body.client : "unknown";
      const { success } = await env.AUDIT_LIMITER.limit({ key });
      if (!success) {
        return json({ error: "That's a lot of checks at once. Wait a minute, then try again." }, 429);
      }
      return json(await crawl(body.url, fetchImpl));
    }
    if (pathname === "/links" && Array.isArray(body.urls)) {
      const urls = body.urls.filter((u): u is string => typeof u === "string");
      return json({ links: await checkLinks(urls, fetchImpl) });
    }
    return json({ error: "Not found." }, 404);
  } catch (error) {
    if (error instanceof UnsafeUrlError || error instanceof CrawlError) {
      return json({ error: error.message }, 422);
    }
    if (error instanceof SyntaxError) return json({ error: "Invalid request." }, 400);
    if (error instanceof Error && error.name === "TimeoutError") {
      return json({ error: "The site took too long to respond." }, 422);
    }
    console.error(error);
    return json({ error: "The site couldn't be reached." }, 422);
  }
}

export default {
  fetch: (request: Request, env: Env) => handle(request, env, (input, init) => fetch(input, init)),
};
