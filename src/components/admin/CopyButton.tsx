"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Copier", className = "btn-ghost py-2" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? "Copié ✓" : label}
    </button>
  );
}
