"use client";

import { useState } from "react";

export function CopyLink() {
  const [label, setLabel] = useState("Copy report link");
  return (
    <button
      type="button" className="secondary" aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.origin + location.pathname);
          setLabel("Link copied");
        } catch {
          setLabel("Copy the address bar instead");
        }
        setTimeout(() => setLabel("Copy report link"), 2500);
      }}
    >
      {label}
    </button>
  );
}
