"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { track } from "@/lib/analytics";
import { normalizeDomain, scanCtaHref } from "./scanHandoff";
import styles from "./ScanCta.module.css";

type Props = {
  /** Level the run finished on, for attribution. No domain is ever sent. */
  levelId: string;
  chapter: number;
};

/**
 * Shown once the campaign is complete — the highest-intent moment in the game.
 * The player has just spent ten minutes rehearsing a DMARC rollout, so this hands
 * them the real scan on their own domain rather than a generic link out.
 *
 * Deliberately not gated on claiming a leaderboard score: claiming is a game-loop
 * step some players skip, and the scan is the point.
 */
export default function ScanCta({ levelId, chapter }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const domain = normalizeDomain(value);
    if (!domain) {
      setError("ENTER A DOMAIN LIKE YOURDOMAIN.COM");
      return;
    }
    setError(null);
    // Privacy: the game's event contract forbids sending player-supplied content,
    // so the domain travels in the URL and stays out of analytics.
    track("dmarc_game_scan_cta_submitted", { levelId, chapter });
    // A full navigation rather than a router push: it tears down the audio and
    // canvas cleanly, and drops the player out of fullscreen if they were in it.
    window.location.assign(scanCtaHref(domain));
  };

  return (
    <form className={styles.scanCta} onSubmit={submit}>
      <label htmlFor="scan-cta-domain">
        <span>THAT WAS A DRILL. NOW CHECK YOUR REAL DOMAIN.</span>
        <small>FREE EMAIL SECURITY SCORE · SPF, DKIM, DMARC · NO SIGNUP</small>
      </label>
      <div className={styles.controls}>
        <input
          id="scan-cta-domain"
          name="domain"
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="yourdomain.com"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "scan-cta-error" : undefined}
        />
        <button type="submit">SCAN MY DOMAIN</button>
      </div>
      {error ? <p id="scan-cta-error" className={styles.error} role="alert">{error}</p> : null}
    </form>
  );
}
