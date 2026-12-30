import { parse, type HTMLElement } from "node-html-parser";
import type { CheckResult, CheckStatus, CrawlResult, LinkResult } from "./types";

export type PageFacts = {
  title: string | null;
  description: string | null;
  headings: { level: number; text: string }[];
  images: { src: string; hasAlt: boolean }[];
  links: string[];
  text: string;
  wordCount: number;
  lang: string | null;
  viewport: string | null;
  canonical: string | null;
  robotsMeta: string | null;
  ogTitle: string | null;
  ogImage: string | null;
};

const clean = (s: string | null | undefined) => s?.replace(/\s+/g, " ").trim() || null;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shorten = (s: string, max = 90) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function readPage(html: string, pageUrl: string): PageFacts {
  const root = parse(html, { comment: false });

  const meta = (key: string) => {
    const tag = root.querySelectorAll("meta").find((m) => {
      const name = m.getAttribute("name") ?? m.getAttribute("property");
      return name?.toLowerCase() === key;
    });
    return clean(tag?.getAttribute("content"));
  };
  const hasRel = (el: HTMLElement, rel: string) =>
    (el.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes(rel);

  // An inline SVG can hold its own <title>, so skip those.
  const titleTag = root.querySelectorAll("title").find((t) => !t.closest("svg"));
  const title = clean(titleTag?.text);
  const canonical = clean(
    root.querySelectorAll("link").find((l) => hasRel(l, "canonical"))?.getAttribute("href"),
  );

  const base = new URL(pageUrl);
  const site = (host: string) => host.replace(/^www\./, "");
  const links = new Set<string>();
  for (const a of root.querySelectorAll("a[href]")) {
    try {
      const url = new URL(a.getAttribute("href") ?? "", base);
      url.hash = "";
      const sameSite = site(url.hostname) === site(base.hostname);
      if (/^https?:$/.test(url.protocol) && sameSite && url.toString() !== base.toString()) {
        links.add(url.toString());
      }
    } catch {
      // Not a usable link, so there is nothing to test.
    }
  }

  const headings = root.querySelectorAll("h1,h2,h3,h4,h5,h6").map((h) => ({
    level: Number(h.tagName[1]),
    text: clean(h.text) ?? "",
  }));
  const images = root.querySelectorAll("img").map((img) => ({
    src: img.getAttribute("src") ?? img.getAttribute("data-src") ?? "(no address)",
    hasAlt: img.hasAttribute("alt"),
  }));

  const facts = {
    title,
    description: meta("description"),
    headings,
    images,
    links: [...links],
    lang: clean(root.querySelector("html")?.getAttribute("lang")),
    viewport: meta("viewport"),
    canonical,
    robotsMeta: meta("robots"),
    ogTitle: meta("og:title"),
    ogImage: meta("og:image"),
  };

  // Last, because this removes parts of the tree.
  const body = root.querySelector("body") ?? root;
  body.querySelectorAll("script,style,noscript,template,svg").forEach((el) => el.remove());
  const text = clean(body.structuredText) ?? "";
  return { ...facts, text, wordCount: text ? text.split(" ").length : 0 };
}

/** True when robots.txt tells every crawler to stay away from the whole site. */
export function blocksEveryone(robotsTxt: string | null): boolean {
  let applies = false;
  let readingAgents = false;
  let blocked = false;
  for (const raw of (robotsTxt ?? "").split(/\r?\n/)) {
    const [, key, value] = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(raw) ?? [];
    if (!key) continue;
    if (key.toLowerCase() === "user-agent") {
      if (!readingAgents) applies = false; // A new group starts here
      readingAgents = true;
      if (value === "*") applies = true;
    } else {
      readingAgents = false;
      if (applies && key.toLowerCase() === "disallow" && value === "/") blocked = true;
      if (applies && key.toLowerCase() === "allow" && value === "/") return false;
    }
  }
  return blocked;
}

export function runChecks(page: PageFacts, crawl: CrawlResult, links: LinkResult[]): CheckResult[] {
  const results: CheckResult[] = [];
  const add = (
    id: string,
    title: string,
    weight: number,
    [status, finding, fix = "", evidence]: [CheckStatus, string, string?, string[]?],
  ) => results.push({ id, title, weight, status, finding, fix, ...(evidence?.length ? { evidence } : {}) });

  const noindex = [page.robotsMeta, crawl.robotsHeader].some((v) => /\b(noindex|none)\b/i.test(v ?? ""));
  add("indexing", "Search engine access", 10,
    noindex
      ? ["fail", "This page tells search engines not to list it.", "Remove the noindex rule if you want this page to appear in search results."]
      : blocksEveryone(crawl.robotsTxt)
        ? ["fail", "robots.txt asks all crawlers to stay away from the whole site.", "Remove the “Disallow: /” rule from robots.txt."]
        : ["pass", "Search engines are allowed to list this page."]);

  add("https", "Secure connection", 9,
    crawl.finalUrl.startsWith("https:")
      ? ["pass", "The page loads over HTTPS."]
      : ["fail", "The page loads over plain HTTP, so browsers mark it as not secure.", "Install a certificate and redirect every HTTP address to HTTPS."]);

  const titleLength = page.title?.length ?? 0;
  add("title", "Page title", 9,
    !page.title
      ? ["fail", "The page has no title.", "Add a title of about 30 to 60 characters that names the page and the business."]
      : titleLength < 15
        ? ["warn", `The title is only ${plural(titleLength, "character")} long.`, "Say what the page offers as well as its name. Aim for about 30 to 60 characters."]
        : titleLength > 65
          ? ["warn", `The title is ${titleLength} characters long, so search results may cut it off.`, "Shorten it to about 60 characters, with the important words first."]
          : ["pass", `The title is ${titleLength} characters long, which fits in search results.`]);

  const broken = links.filter((l) => l.broken);
  const tested = links.filter((l) => l.status !== null).length;
  add("links", "Broken links", 8,
    broken.length
      ? ["fail", `${broken.length} of the ${plural(tested, "link")} tested ${broken.length === 1 ? "is" : "are"} broken.`, "Correct each address, or remove the link.", broken.map((l) => `${l.url} (status ${l.status})`)]
      : ["pass", tested ? `${tested === 1 ? "The one link" : `All ${tested} links`} tested on this page ${tested === 1 ? "works" : "work"}.` : "There were no links to other pages on this site to test."]);

  add("viewport", "Mobile layout", 8,
    /width\s*=\s*device-width/i.test(page.viewport ?? "")
      ? ["pass", "The page is set to fit phone screens."]
      : ["fail", "The page doesn't tell phones to fit it to their screen.", "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"> to the page head."]);

  const h1s = page.headings.filter((h) => h.level === 1);
  add("h1", "Main heading", 7,
    h1s.length === 0
      ? ["fail", "The page has no main heading (H1).", "Add one H1 near the top that says what the page is about."]
      : h1s.length > 1
        ? ["warn", `The page has ${h1s.length} main headings (H1).`, "Keep the one that describes the whole page and make the others H2.", h1s.slice(0, 5).map((h) => shorten(h.text || "(empty heading)"))]
        : h1s[0].text
          ? ["pass", "The page has one main heading."]
          : ["warn", "The main heading (H1) has no text.", "Put text in the heading. If it holds an image, describe the page in words as well."]);

  const descriptionLength = page.description?.length ?? 0;
  add("description", "Search description", 7,
    !page.description
      ? ["fail", "The page has no meta description, so search engines pick their own text.", "Write one or two sentences, up to about 155 characters, that give people a reason to click."]
      : descriptionLength < 50 || descriptionLength > 165
        ? ["warn", `The meta description is ${descriptionLength} characters long.`, "Aim for about 70 to 155 characters so it says enough without being cut off."]
        : ["pass", `The meta description is ${descriptionLength} characters long, which fits in search results.`]);

  add("speed", "Server response", 6,
    crawl.responseMs > 1800
      ? ["fail", `The server took ${(crawl.responseMs / 1000).toFixed(1)} seconds to start responding.`, "Add page caching or a CDN, then look at slow database queries and plugins."]
      : crawl.responseMs > 800
        ? ["warn", `The server took ${(crawl.responseMs / 1000).toFixed(1)} seconds to start responding.`, "Aim for under 0.8 seconds. Page caching or a CDN usually helps most."]
        : ["pass", `The server started responding in ${crawl.responseMs} milliseconds.`]);

  const noAlt = page.images.filter((i) => !i.hasAlt);
  add("alt", "Image descriptions", 6,
    noAlt.length
      ? [noAlt.length / page.images.length > 0.3 ? "fail" : "warn", `${noAlt.length} of ${plural(page.images.length, "image")} ${noAlt.length === 1 ? "has" : "have"} no alt attribute.`, "Describe each meaningful image in its alt text. Use alt=\"\" for decoration.", noAlt.slice(0, 5).map((i) => shorten(i.src))]
      : ["pass", page.images.length ? "Every image has an alt attribute." : "The page has no images that need a description."]);

  add("content", "Readable text", 5,
    page.wordCount < 50
      ? ["warn", `Only ${plural(page.wordCount, "word")} of text arrived with the page.`, "If the text loads later through JavaScript, render it on the server so that every crawler can read it."]
      : ["pass", `The page arrives with about ${page.wordCount} words of text.`]);

  const skip = page.headings.find((h, i) => i > 0 && h.level > page.headings[i - 1].level + 1);
  add("headings", "Heading order", 4,
    skip
      ? ["warn", `Heading levels skip a step, first at an H${skip.level}.`, "Go down one level at a time, so an H2 is followed by an H3 and not an H4.", [shorten(skip.text || "(empty heading)")]]
      : ["pass", page.headings.length ? "Heading levels go down in order." : "There are no headings to put in order."]);

  const missingSocial = [!page.ogTitle && "title", !page.ogImage && "image"].filter(Boolean);
  add("social", "Sharing preview", 4,
    missingSocial.length
      ? ["warn", `The sharing preview has no ${missingSocial.join(" or ")}.`, "Add og:title and og:image tags so that shared links look right on social media and in chat apps."]
      : ["pass", "Shared links have a title and an image."]);

  add("canonical", "Preferred address", 3,
    page.canonical
      ? ["pass", "The page names its preferred address."]
      : ["warn", "The page doesn't name its preferred address.", "Add a canonical link so that copies of this address count as one page."]);

  add("sitemap", "Sitemap", 3,
    crawl.hasSitemap
      ? ["pass", "The site has a sitemap."]
      : ["warn", "No sitemap was found in robots.txt or at /sitemap.xml.", "Publish a sitemap and name it in robots.txt so that search engines can find every page."]);

  add("lang", "Page language", 3,
    page.lang
      ? ["pass", `The page says its language is “${page.lang}”.`]
      : ["warn", "The page doesn't say what language it's in.", "Add a language to the html tag, such as <html lang=\"en\">, so screen readers pronounce it correctly."]);

  return results;
}

const STATUS_ORDER = { fail: 0, warn: 1, pass: 2 };
export const byPriority = (a: CheckResult, b: CheckResult) =>
  STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.weight - a.weight;
