import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CopyLink } from "@/components/copy-link";
import { PageMap, TapeKey } from "@/components/page-map";
import { byPriority } from "@/lib/checks";
import { getStore } from "@/lib/store";
import type { CheckResult } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const loadReport = cache(async (id: string) => (UUID.test(id) ? getStore().get(id) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const report = await loadReport((await params).id);
  return {
    title: report ? `Report for ${new URL(report.url).hostname}` : "Report not found",
    robots: { index: false },
  };
}

function Snag({ check }: { check: CheckResult }) {
  return (
    <li id={check.id} className={`snag snag-${check.status}`}>
      <h3>{check.title}</h3>
      <p>{check.finding}</p>
      {check.fix && <p className="fix">{check.fix}</p>}
      {check.evidence && <ul className="evidence">{check.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>}
    </li>
  );
}

export default async function ReportPage({ params }: Props) {
  const report = await loadReport((await params).id);
  if (!report) notFound();

  const { checks, summary } = report;
  const problems = checks.filter((c) => c.status !== "pass").sort(byPriority);
  const passed = checks.filter((c) => c.status === "pass");
  const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });

  return (
    <div className="report">
      <div className="report-main">
        <h1>
          {problems.length === 0
            ? "Nothing to fix"
            : `${problems.length} ${problems.length === 1 ? "thing" : "things"} to fix`}
        </h1>
        <p className="address"><a href={report.url} rel="nofollow noopener noreferrer">{report.url}</a></p>
        <p className="lead">{summary.overview}</p>

        {summary.fixes.length > 0 && (
          <section>
            <h2>Fix these first</h2>
            <ol className="fixes">
              {summary.fixes.map((f) => (
                <li key={f.checkId}>
                  <h3><a href={`#${f.checkId}`}>{f.title}</a></h3>
                  <p>{f.why}</p>
                  <p className="fix">{f.how}</p>
                </li>
              ))}
            </ol>
            {summary.source === "ai" && (
              <p className="form-note">AI wrote this summary from the checks below. Read any suggested wording before you use it.</p>
            )}
          </section>
        )}

        <section>
          <h2>How it looks in search results</h2>
          <div className="listing">
            <span>{new URL(report.url).hostname}</span>
            <strong>{report.pageTitle ?? "This page has no title"}</strong>
            <p>{report.pageDescription ?? "This page has no description, so the search engine picks some text."}</p>
          </div>
          <p className="form-note">This is an estimate. Search engines can show different text.</p>
        </section>

        {problems.length > 0 && (
          <section>
            <h2>Everything to fix</h2>
            <ul className="snags">{problems.map((c) => <Snag key={c.id} check={c} />)}</ul>
          </section>
        )}
        {passed.length > 0 && (
          <section>
            <h2>What’s already fine</h2>
            <ul className="snags">{passed.map((c) => <Snag key={c.id} check={c} />)}</ul>
          </section>
        )}
      </div>

      <aside>
        <PageMap checks={checks} linked />
        <TapeKey />
        <p className="form-note">Checked on {when.format(new Date(report.createdAt))} UTC.</p>
        <div className="actions"><CopyLink /><Link href="/">Check another page</Link></div>
      </aside>
    </div>
  );
}
