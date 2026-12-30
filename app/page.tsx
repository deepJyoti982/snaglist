import { AuditForm } from "@/components/audit-form";
import { PageMap, TapeKey } from "@/components/page-map";

const SAMPLE = [
  { id: "title", title: "Page title", status: "warn" },
  { id: "alt", title: "Image descriptions", status: "fail" },
  { id: "links", title: "Broken links", status: "fail" },
  { id: "description", title: "Search description", status: "fail" },
  { id: "sitemap", title: "Sitemap", status: "warn" },
] as const;

export default function Home() {
  return (
    <div className="home">
      <div className="intro">
        <h1>See what needs fixing on any web page</h1>
        <p className="lead">
          Builders walk through a new house and tape every fault before handover. Snaglist does that
          for a web page: 15 checks, then the three fixes to make first.
        </p>
        <AuditForm />
      </div>
      <figure className="sample">
        <PageMap checks={[...SAMPLE]} />
        <figcaption>A sample page after a check. <TapeKey /></figcaption>
      </figure>
    </div>
  );
}
