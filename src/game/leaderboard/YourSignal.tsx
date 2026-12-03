"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { getLeaderboard, readSocialProfile } from "../socialClient";
import type { BoardScope, PlayerStanding } from "../socialTypes";
import styles from "./leaderboard.module.css";

type State =
  | { kind: "loading" }
  | { kind: "no-pilot" }
  | { kind: "no-run"; callsign: string }
  | { kind: "standing"; standing: PlayerStanding };

/**
 * The visitor's own row, resolved in the browser.
 *
 * The pilot identity lives in localStorage and nowhere else — the game asks for
 * no account — so the server rendering this page cannot know who is reading it.
 * That makes this the one part of the board that has to hydrate rather than
 * ship in the HTML, and why the panel holds its own height while it does.
 */
export default function YourSignal({ scope }: { scope: BoardScope }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  // One async resolve, one setState in its callback. The read and the board
  // request are deliberately in the same task: setState called straight from
  // an effect body triggers a cascading render, and the no-pilot branch would
  // otherwise do exactly that.
  useEffect(() => {
    let active = true;

    async function resolve(): Promise<State> {
      const profile = readSocialProfile();
      if (!profile) return { kind: "no-pilot" };
      try {
        const board = await getLeaderboard(scope, profile.playerId);
        track("dmarc_game_board_standing_viewed", {
          scope,
          surface: "leaderboard_page",
          placed: Boolean(board.standing),
        });
        return board.standing
          ? { kind: "standing", standing: board.standing }
          : { kind: "no-run", callsign: profile.callsign };
      } catch {
        // The board being unreachable and the pilot not being on it look the
        // same from here, and neither is worth an error state on a page whose
        // main content already rendered.
        return { kind: "no-run", callsign: profile.callsign };
      }
    }

    void resolve().then((next) => {
      if (active) setState(next);
    });
    return () => { active = false; };
  }, [scope]);

  return (
    <aside className={styles.signal} aria-label="Your standing">
      <p className={styles.signalLabel}>YOUR SIGNAL</p>
      {state.kind === "standing" ? (
        <>
          <strong className={styles.signalRank}>#{state.standing.position}</strong>
          <p className={styles.signalName}>{state.standing.callsign}</p>
          <dl className={styles.signalFacts}>
            <div><dt>BEST SCORE</dt><dd>{state.standing.score.toLocaleString("en-US")}</dd></div>
            <div><dt>MISSION RANK</dt><dd>{state.standing.rank}</dd></div>
            <div>
              <dt>PERCENTILE</dt>
              <dd>
                TOP {Math.max(1, Math.ceil((state.standing.position / state.standing.totalPilots) * 100))}%
              </dd>
            </div>
          </dl>
          {state.standing.provisional ? (
            <small>Today&apos;s board is still open. Your position can move until it closes.</small>
          ) : (
            <small>Verified on the server. Beat your own score to move up.</small>
          )}
        </>
      ) : state.kind === "no-run" ? (
        <>
          <strong className={styles.signalRank}>--</strong>
          <p className={styles.signalName}>{state.callsign}</p>
          <small>
            No verified run on this board yet. Finish a campaign run and your score lands here.
          </small>
        </>
      ) : state.kind === "no-pilot" ? (
        <>
          <strong className={styles.signalRank}>--</strong>
          <p className={styles.signalName}>NO FLIGHT RECORD</p>
          <small>
            Scores are kept in this browser under a callsign you pick. There is no account and no
            signup.
          </small>
        </>
      ) : (
        <>
          <strong className={styles.signalRank} aria-hidden="true">·</strong>
          <p className={styles.signalName}>SCANNING…</p>
        </>
      )}
      <Link
        href="/games/dmarc-starfighter"
        className={styles.signalCta}
        onClick={() => track("dmarc_game_board_play_clicked", { scope, slot: "your_signal" })}
      >
        FLY A RUN
      </Link>
    </aside>
  );
}
