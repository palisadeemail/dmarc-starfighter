import type { LeaderboardEntry } from "../socialTypes";
import styles from "./leaderboard.module.css";

export function missionTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

// The top three get an arcade medal glyph instead of a number, the same three
// the in-game board uses, so a player who saw one there recognises it here.
const MEDALS = ["◆", "◇", "△"] as const;

export default function BoardTable({
  rows,
  caption,
}: {
  rows: LeaderboardEntry[];
  caption: string;
}) {
  return (
    <table className={styles.board}>
      <caption className={styles.srOnly}>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">POS</th>
          <th scope="col">PILOT</th>
          <th scope="col">SCORE</th>
          <th scope="col">RANK</th>
          <th scope="col">TIME</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((entry) => (
          <tr key={`${entry.position}-${entry.callsign}`} className={entry.position <= 3 ? styles.podium : undefined}>
            <td>{entry.position <= 3 ? MEDALS[entry.position - 1] : `#${entry.position}`}</td>
            <td>{entry.callsign}</td>
            <td>{entry.score.toLocaleString("en-US")}</td>
            <td>
              {entry.rank}{" "}
              <span
                className={styles.verified}
                title={entry.verification === "verified-replay" ? "Replay verified" : "Server verified"}
              >
                ◆
              </span>
            </td>
            <td>{missionTime(entry.elapsedSeconds)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
