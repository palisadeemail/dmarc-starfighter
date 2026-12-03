import styles from "./route.module.css";

export default function Loading() {
  return (
    <div className={styles.page}>
      <div className={styles.loading} role="status">
        <div aria-hidden="true"><i /><i /><i /></div>
        <strong>CONNECTING DOMAIN BEACON</strong>
      </div>
    </div>
  );
}
