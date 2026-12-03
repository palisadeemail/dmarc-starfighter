"use client";

import styles from "./route.module.css";

export default function ErrorScreen({ reset }: { reset: () => void }) {
  return (
    <div className={styles.page}>
      <section className={styles.fallback}>
        <h1>Signal interrupted</h1>
        <p>The game could not initialize. No score or domain information was sent anywhere.</p>
        <button type="button" onClick={reset}>Retry game</button>
      </section>
    </div>
  );
}
