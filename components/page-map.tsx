import type { CheckResult } from "@/lib/types";

const ZONES: { name: string; kind: string; ids: string[] }[] = [
  { name: "Browser tab and address", kind: "bar", ids: ["title", "https", "canonical"] },
  { name: "Headings", kind: "heading", ids: ["h1", "headings"] },
  { name: "Images", kind: "image", ids: ["alt"] },
  { name: "Text and links", kind: "text", ids: ["content", "links"] },
  { name: "Search and sharing", kind: "listing", ids: ["description", "social", "indexing", "sitemap"] },
  { name: "Under the surface", kind: "plain", ids: ["viewport", "speed", "lang"] },
];

type Snag = Pick<CheckResult, "id" | "title" | "status">;

/** A drawing of the page with tape stuck where each problem is. */
export function PageMap({ checks, linked = false }: { checks: Snag[]; linked?: boolean }) {
  return (
    <div className="map">
      {ZONES.map((zone) => {
        const snags = zone.ids.flatMap((id) => checks.filter((c) => c.id === id && c.status !== "pass"));
        return (
          <section key={zone.name} className={`zone zone-${zone.kind}`} aria-label={zone.name}>
            <span className="zone-name">{zone.name}</span>
            <div className="zone-art" aria-hidden="true"><i /><i /><i /></div>
            {snags.length > 0 && (
              <ul className="tapes">
                {snags.map((s) => (
                  <li key={s.id}>
                    {linked
                      ? <a className={`tape tape-${s.status}`} href={`#${s.id}`}>{s.title}</a>
                      : <span className={`tape tape-${s.status}`}>{s.title}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function TapeKey() {
  return (
    <p className="key">
      <span><i className="swatch swatch-fail" />Needs fixing</span>
      <span><i className="swatch swatch-warn" />Could be better</span>
    </p>
  );
}
