import { readPage, runChecks } from "@/lib/checks";
import { AuditError, crawlPage, testLinks } from "@/lib/crawler";
import { parsePublicUrl, UnsafeUrlError } from "@/lib/safe-url";
import { getStore } from "@/lib/store";
import { summarize } from "@/lib/summary";

export const maxDuration = 60;

const HOUR = 60 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
    if (typeof body?.url !== "string") throw new AuditError("Enter a website address.", 400);

    const url = parsePublicUrl(body.url).toString();
    const store = getStore();

    // A page checked in the last hour gets the same report, which saves crawls and AI calls.
    const recent = await store.findRecent(url, HOUR);
    if (recent) return Response.json({ id: recent });

    const dailyLimit = Number(process.env.DAILY_AUDIT_LIMIT) || 100;
    if ((await store.countSince(24 * HOUR)) >= dailyLimit) {
      throw new AuditError("Today's limit for new checks has been reached. Try again tomorrow.", 429);
    }

    // Vercel sets x-real-ip itself, so visitors can't fake it there.
    const client = request.headers.get("x-real-ip") ?? "local";
    const crawl = await crawlPage(url, client);
    const page = readPage(crawl.html, crawl.finalUrl);
    const links = await testLinks(page.links.slice(0, 10));
    const checks = runChecks(page, crawl, links);
    const summary = await summarize(crawl.finalUrl, page, checks);

    const id = await store.save(url, {
      url: crawl.finalUrl,
      pageTitle: page.title,
      pageDescription: page.description,
      responseMs: crawl.responseMs,
      checks,
      summary,
    });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof AuditError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof UnsafeUrlError) return Response.json({ error: error.message }, { status: 400 });
    console.error(error);
    return Response.json({ error: "The check couldn't be finished. Try again in a minute." }, { status: 500 });
  }
}
