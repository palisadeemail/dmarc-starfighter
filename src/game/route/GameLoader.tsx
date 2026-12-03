"use client";

import dynamic from "next/dynamic";
import type { PublicScoreCard } from "../socialTypes";
import styles from "./route.module.css";

const GameClient = dynamic(
  () => import("../GameClient"),
  {
    ssr: false,
    loading: () => (
      <div className={styles.loading} role="status">
        <div aria-hidden="true"><i /><i /><i /></div>
        <strong>INITIALIZING DMARC STAR FIGHTER</strong>
        <span>Loading fighter systems and DMARC training data…</span>
      </div>
    ),
  },
);

export default function GameLoader({ sharedCard = null }: { sharedCard?: PublicScoreCard | null }) {
  return <GameClient sharedCard={sharedCard} />;
}
