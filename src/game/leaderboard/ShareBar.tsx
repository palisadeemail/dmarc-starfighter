"use client";

import { useState } from "react";
import { track } from "@/lib/analytics";
import styles from "./leaderboard.module.css";

/**
 * The share row. `url` is the absolute, canonical board URL for the scope on
 * screen, built on the server so the copied link never carries a preview host,
 * a UTM tail, or whatever query the visitor happened to arrive with.
 */
export default function ShareBar({ url, scope }: { url: string; scope: string }) {
  const [copied, setCopied] = useState(false);
  const text = "The DMARC Star Fighter world leaderboard. Can you crack the top ten?";

  async function copy() {
    try {
      // A share sheet is what a phone actually wants; the clipboard is the
      // desktop fallback. `navigator.share` is absent on desktop Chrome and
      // Firefox, so the check is a real branch rather than a formality.
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: "DMARC Star Fighter leaderboard", text, url });
        track("dmarc_game_board_shared", { scope, channel: "native" });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
      track("dmarc_game_board_shared", { scope, channel: "clipboard" });
    } catch {
      // A cancelled share sheet and a denied clipboard both land here, and
      // neither is worth an error message.
    }
  }

  return (
    <div className={styles.shareBar}>
      <button type="button" className={styles.shareButton} onClick={() => void copy()}>
        {copied ? "LINK COPIED ✓" : "COPY LINK"}
      </button>
      <a
        className={styles.shareButton}
        href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track("dmarc_game_board_shared", { scope, channel: "x" })}
      >
        SHARE ON X
      </a>
      <a
        className={styles.shareButton}
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track("dmarc_game_board_shared", { scope, channel: "linkedin" })}
      >
        SHARE ON LINKEDIN
      </a>
    </div>
  );
}
