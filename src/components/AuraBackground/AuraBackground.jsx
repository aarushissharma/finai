import styles from './AuraBackground.module.css';
 
export default function AuraBackground() {
  return (
    <div className={styles.root} aria-hidden="true">
      <div className={styles.blobBlue} />
      <div className={styles.blobOrange} />
      <div className={styles.blobBlue2} />
      <div className={styles.noise} />
    </div>
  );
}
 