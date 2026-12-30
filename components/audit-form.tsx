"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function AuditForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = String(new FormData(event.currentTarget).get("url") ?? "");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/audits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const result = (await response.json()) as { id?: string; error?: string };
      if (!result.id) throw new Error(result.error);
      router.push(`/r/${result.id}`); // Stay busy until the report opens
    } catch (e) {
      const message = e instanceof Error && !(e instanceof TypeError || e instanceof SyntaxError) ? e.message : "";
      setError(message || "The check couldn't be finished. Look at your connection, then try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="audit-form" noValidate>
      <label htmlFor="url">Page address</label>
      <div className="field">
        <input
          id="url" name="url" type="text" inputMode="url" autoComplete="url" autoCapitalize="none"
          spellCheck={false} placeholder="example.com" readOnly={busy}
          aria-invalid={error ? true : undefined} aria-describedby="form-status"
        />
        <button disabled={busy}>{busy ? "Checking…" : "Check this page"}</button>
      </div>
      <p id="form-status" role="status" className={error ? "form-error" : "form-note"}>
        {error || (busy ? "Reading the page and testing its links. This can take up to a minute." : "Reports are open to anyone with the link.")}
      </p>
    </form>
  );
}
