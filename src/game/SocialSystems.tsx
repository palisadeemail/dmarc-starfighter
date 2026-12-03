"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { getLatestDispatch, getLeaderboard } from "./socialClient";
import {
  BOARD_SCOPES,
  pilotCount,
  type BoardScope,
  type DispatchResponse,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type PublicScoreCard,
  type SocialProfile,
} from "./socialTypes";
import styles from "./social.module.css";

function countdownUntil(iso: string) {
  const seconds = Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function VerificationMark({ replay = false }: { replay?: boolean }) {
  return <span className={styles.verified} title={replay ? "Replay verified" : "Server verified"}>◆</span>;
}

function topPercent(position: number, totalPilots: number) {
  return Math.max(1, Math.ceil((position / totalPilots) * 100));
}

export function LeaderboardScreen({
  profile,
  onFly,
  onClose,
  // Set only when the visitor arrived on a /share/<runId> link. The board is
  // then the landing view rather than a detour off the title, so it has to
  // answer "whose score am I looking at" before it answers anything else.
  sharedCard = null,
}: {
  profile: SocialProfile;
  onFly: (levelIndex: number) => void;
  onClose: () => void;
  sharedCard?: PublicScoreCard | null;
}) {
  // The board ranks whole runs, so the tabs pick a range, not a chapter.
  const [scope, setScope] = useState<BoardScope>("all-time");
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [status, setStatus] = useState("SCANNING WORLD SIGNAL…");
  const [tick, setTick] = useState(0);

  const loadBoard = useCallback(async () => {
    setStatus("SCANNING WORLD SIGNAL…");
    try {
      const response = await getLeaderboard(scope, profile.playerId);
      setBoard(response);
      setStatus("");
      track("dmarc_game_leaderboard_viewed", {
        mode: "standard",
        scope,
        rank_band: response.standing ? Math.ceil(response.standing.position / 100) * 100 : 0,
      });
    } catch {
      setBoard(null);
      setStatus("WORLD SIGNAL LOST · YOUR LOCAL SCORES ARE SAFE");
    }
  }, [profile.playerId, scope]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadBoard(), 0);
    return () => window.clearTimeout(timer);
  }, [loadBoard]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // A shared run only has a position on the all-time board: `getPublicScoreCard`
  // ranks it there and leaves `position` null when the run is not that pilot's
  // all-time best, so the daily tab shows the banner without a pinned row.
  const sharedRow = useMemo<LeaderboardEntry | null>(() => {
    if (!sharedCard?.position || scope !== "all-time") return null;
    return {
      position: sharedCard.position,
      callsign: sharedCard.callsign,
      score: sharedCard.score,
      rank: sharedCard.rank,
      elapsedSeconds: sharedCard.elapsedSeconds,
      verification: sharedCard.verification,
      isPlayer: false,
    };
  }, [scope, sharedCard]);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const sharedRowRef = useRef<HTMLTableRowElement | null>(null);

  const rows = useMemo(() => {
    if (!board) return [];
    const base = board.playerWindow.length > 0
      ? [...board.top.slice(0, 5), ...board.playerWindow]
      : board.top;
    // The board already lists the shared run whenever it placed high enough.
    // Pinning it a second time would show the same pilot twice.
    if (!sharedRow || base.some((entry) => entry.position === sharedRow.position)) return base;
    return [...base, sharedRow].sort((a, b) => a.position - b.position);
  }, [board, sharedRow]);

  // A shared run usually places outside the top few, so the row the visitor
  // came to see starts below the fold. Scroll the panel itself rather than
  // calling scrollIntoView, which would also scroll the page and drag the
  // whole game stage out of view.
  useEffect(() => {
    // Next frame, not this one: the panel is a flex child with a min-height
    // floor, so at effect time it is still at that floor and centring against
    // it lands the row at the top of the settled, taller panel.
    const frame = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      const row = sharedRowRef.current;
      if (!panel || !row) return;
      const offset = row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      panel.scrollTop += offset - (panel.clientHeight - row.offsetHeight) / 2;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [rows]);

  return (
    <section className={styles.socialScreen} aria-labelledby="world-board-title">
      {sharedCard ? (
        <div className={styles.challengeHeader}>
          <p>CHALLENGE RECEIVED · VERIFIED FLIGHT</p>
          <h2 id="world-board-title">{sharedCard.callsign}</h2>
          <div className={styles.challengeScore}>
            <strong>{sharedCard.score.toLocaleString()}</strong>
            <span>POINTS</span>
          </div>
          <ul className={styles.challengeFacts}>
            <li><b>RANK</b>{sharedCard.rank} <VerificationMark replay={sharedCard.verification === "verified-replay"} /></li>
            {sharedCard.position ? (
              <li><b>ALL TIME</b>#{sharedCard.position} OF {sharedCard.totalPilots.toLocaleString()}</li>
            ) : null}
            {sharedCard.topPercent ? <li><b>PERCENTILE</b>TOP {sharedCard.topPercent}%</li> : null}
          </ul>
        </div>
      ) : (
        <div className={styles.boardHeader}>
          <div>
            <p>GLOBAL DEFENSE NETWORK · STANDARD</p>
            <h2 id="world-board-title">{scope === "all-time" ? "BEST RUNS EVER" : "BEST RUNS TODAY"}</h2>
          </div>
          {/* Only the daily board closes. The all-time board just keeps going. */}
          <div className={styles.closeClock} aria-live="off">
            <span>{board?.closesAt ? "BOARD CLOSES · 00:00 UTC" : "ALL-TIME BOARD · NEVER CLOSES"}</span>
            <strong>{board?.closesAt ? countdownUntil(board.closesAt) : "∞"}</strong>
            <i aria-hidden="true">{tick % 2 === 0 ? "▮" : " "}</i>
          </div>
        </div>
      )}

      <div className={styles.chapterTabs} aria-label="Leaderboard range">
        {BOARD_SCOPES.map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={scope === item}
            onClick={() => setScope(item)}
          >
            {item === "all-time" ? "ALL TIME" : "TODAY"}
          </button>
        ))}
      </div>

      <div className={styles.boardLayout}>
        <div className={styles.tablePanel}>
          <div className={styles.signalLabel}>
            <span>{board?.demo ? "PREVIEW FLIGHT NET" : "LIVE WORLD SIGNAL"}</span>
            <b>{board ? pilotCount(board.totalPilots) : "CONNECTING"}</b>
          </div>
          {/* Only the list scrolls. The signal label sits outside it so the
              column headings can stick to 0 rather than to its height. */}
          <div className={styles.tableScroll} ref={panelRef}>
            {rows.length > 0 ? (
              <table className={styles.leaderTable}>
                <caption className={styles.srOnly}>World leaderboard, {scope === "all-time" ? "all time" : "today"}</caption>
                <thead><tr><th>POS</th><th>PILOT</th><th>SCORE</th><th>RANK</th></tr></thead>
                <tbody>
                  {rows.map((entry, index) => {
                    const isShared = sharedRow?.position === entry.position && !entry.isPlayer;
                    return (
                      <tr
                        key={`${entry.position}-${entry.callsign}-${index}`}
                        ref={isShared ? sharedRowRef : undefined}
                        className={entry.isPlayer ? styles.playerRow : isShared ? styles.sharedRow : undefined}
                      >
                        <td>{entry.position <= 3 ? ["◆", "◇", "△"][entry.position - 1] : `#${entry.position}`}</td>
                        <td>{entry.callsign} {entry.isPlayer ? <em>YOU</em> : isShared ? <em className={styles.sharedTag}>SHARED</em> : null}</td>
                        <td>{entry.score.toLocaleString()}</td>
                        <td>{entry.rank} <VerificationMark replay={entry.verification === "verified-replay"} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <p className={styles.status}>{status}</p>}
          </div>
        </div>

      </div>

      <div className={styles.socialActions}>
        <button className={styles.primaryAction} type="button" onClick={() => onFly(0)}>
          {sharedCard ? "BEAT THIS SCORE" : "FLY A RUN"}
        </button>
        {sharedCard ? null : (
          <button type="button" onClick={() => void loadBoard()}>REFRESH SIGNAL</button>
        )}
        <button type="button" onClick={onClose}>{sharedCard ? "GO TO TITLE" : "RETURN TO TITLE"}</button>
      </div>
    </section>
  );
}

export function DispatchScreen({
  profile,
  onFly,
  onClose,
}: {
  profile: SocialProfile;
  onFly: (levelIndex: number) => void;
  onClose: () => void;
}) {
  const [response, setResponse] = useState<DispatchResponse | null>(null);
  const [status, setStatus] = useState("DECODING SEALED TRANSMISSION…");

  useEffect(() => {
    let active = true;
    void getLatestDispatch(profile.playerId).then((next) => {
      if (!active) return;
      setResponse(next);
      setStatus("");
      track("dmarc_game_dispatch_viewed", { channel: "in_game", has_dispatch: Boolean(next.dispatch) });
    }).catch(() => {
      if (active) setStatus("DISPATCH SIGNAL UNAVAILABLE · TRY AGAIN LATER");
    });
    return () => { active = false; };
  }, [profile.playerId]);

  const dispatch = response?.dispatch;

  return (
    <section className={`${styles.socialScreen} ${styles.dispatchScreen}`} aria-labelledby="dispatch-title">
      <div className={styles.dispatchTopline}>
        <span>PALISADE DEFENSE NETWORK</span>
        <b>SEALED · DAILY TRANSMISSION</b>
      </div>
      <div className={styles.dispatchCard}>
        <div className={`${styles.socialIcon} ${styles.dispatchIcon}`} aria-hidden="true" />
        <p>DAILY DISPATCH</p>
        <h2 id="dispatch-title">{dispatch ? "FINAL SIGNAL RECEIVED" : "NO SEALED SIGNAL YET"}</h2>
        {dispatch ? (
          <>
            <span>{dispatch.day} · {dispatch.callsign}</span>
            <div className={styles.dispatchStanding}>
              <strong>#{dispatch.finalPosition}</strong>
              <div>
                <b>FINAL WORLD POSITION</b>
                <p>{dispatch.score.toLocaleString()} POINTS · RANK {dispatch.rank}</p>
                <p>TOP {topPercent(dispatch.finalPosition, dispatch.totalPilots)}% OF {pilotCount(dispatch.totalPilots)}</p>
              </div>
            </div>
            <div className={styles.medals}>
              {dispatch.medals.map((medal) => <span key={medal}>◆ {medal}</span>)}
            </div>
            <small>FINALIZED AT 00:05 UTC · THIS POSITION WILL NOT CHANGE</small>
          </>
        ) : (
          <>
            <p className={styles.dispatchEmpty}>
              Fly a verified mission today. Your final world position arrives here after the board seals at 00:05 UTC tomorrow.
            </p>
            <small>{response?.demo ? "PREVIEW FLIGHT NET · PERSISTENCE REQUIRES THE PRODUCTION DATABASE" : status}</small>
          </>
        )}
      </div>
      <div className={styles.socialActions}>
        <button className={styles.primaryAction} type="button" onClick={() => onFly(0)}>FLY ANOTHER RUN</button>
        <button type="button" onClick={onClose}>RETURN TO TITLE</button>
      </div>
    </section>
  );
}
