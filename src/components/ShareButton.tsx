"use client";
import { useEffect, useState } from "react";

// Always the address people in Uganda can reach (see cloudflare-proxy), whichever one this page was opened from.
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://bettsbirds.pages.dev";

type Note = "copied" | "failed" | null;

/** Opens the phone's own share menu; where there isn't one, copies the link instead. */
export function ShareButton() {
  const [note, setNote] = useState<Note>(null);

  useEffect(() => {
    if (note !== "copied") return;
    const id = setTimeout(() => setNote(null), 2500);
    return () => clearTimeout(id);
  }, [note]);

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Betts’ Birds", text: "See every bird heard in the garden", url: SITE });
        return;
      } catch (e) {
        // closing the share menu is not a problem; anything else falls back to copying
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(SITE);
      setNote("copied");
    } catch {
      setNote("failed");
    }
  };

  return (
    <div>
      <button type="button" onClick={share} className="btn-primary tap">
        {note === "copied" ? "Link copied" : "Share website with friends"}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {note === "copied" ? (
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          ) : (
            <>
              <path d="M12 15V3.5" />
              <path d="M7.5 8L12 3.5 16.5 8" />
              <path d="M5 12.5V20h14v-7.5" />
            </>
          )}
        </svg>
      </button>
      <p role="status" className={note === "failed" ? "mt-2 text-[13px]" : "sr-only"} style={{ color: "var(--muted)" }}>
        {note === "copied" && "Link copied"}
        {note === "failed" && (
          <>
            Copy this link: <span className="select-all">{SITE}</span>
          </>
        )}
      </p>
    </div>
  );
}
