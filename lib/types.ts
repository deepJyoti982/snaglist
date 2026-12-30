export type CheckStatus = "fail" | "warn" | "pass";

export type CheckResult = {
  id: string;
  title: string;
  status: CheckStatus;
  /** What was found on this page. */
  finding: string;
  /** How to fix it. Empty when the check passes. */
  fix: string;
  /** 1 to 10. Used to order problems when the AI summary isn't available. */
  weight: number;
  /** Short examples from the page, such as image paths or broken links. */
  evidence?: string[];
};

export type CrawlResult = {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  /** Time until the final response's headers arrived, measured from Cloudflare. */
  responseMs: number;
  redirects: number;
  html: string;
  truncated: boolean;
  robotsHeader: string | null;
  hasRobotsTxt: boolean;
  /** Content of robots.txt, capped. Null when missing. */
  robotsTxt: string | null;
  hasSitemap: boolean;
};

export type LinkResult = { url: string; status: number | null; broken: boolean };

export type Summary = {
  source: "ai" | "rules";
  overview: string;
  fixes: { checkId: string; title: string; why: string; how: string }[];
};

export type Report = {
  id: string;
  createdAt: string;
  url: string;
  pageTitle: string | null;
  pageDescription: string | null;
  responseMs: number;
  checks: CheckResult[];
  summary: Summary;
};
