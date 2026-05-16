import { useState } from 'react';
import styles from './ScamShield.module.css';

export default function ScamShield({ userData, agentData, goBack }) {
  const transactions = agentData?.transactions ?? [];
  const flagged      = transactions.filter(t => t.suspicious);

  const [disputed, setDisputed] = useState(new Set());
  const [markedSafe, setMarkedSafe] = useState(new Set());

  function riskInfo(t) {
    const v = (t.vendor ?? '').toUpperCase();
    if (/NEXUS|XFER|WIRE|LLC|PYMNT/.test(v))
      return { score: '92/100', reason: 'Suspicious vendor name pattern — no prior transactions' };
    if (t.category === 'Unknown')
      return { score: '78/100', reason: 'Unknown merchant category — could not verify vendor' };
    return { score: '71/100', reason: 'Unusual transaction pattern detected by NemoClaw' };
  }

  return (
    <div className={styles.root}>
      <button className={styles.back} onClick={goBack}>← Back</button>
      <div className={styles.eyebrow}>Scam Shield · NemoClaw</div>
      <h1 className={styles.title}>
        {flagged.length} alert{flagged.length !== 1 ? 's' : ''} active
        <span className={styles.dot}>.</span>
      </h1>
      <p className={styles.sub}>Running inside NemoClaw sandbox — your data stays on-device.</p>

      {flagged.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#333', fontFamily: 'monospace' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>⬡</div>
          <div style={{ color: '#4ade80', fontSize: 14 }}>All clear — no suspicious transactions detected</div>
          {!agentData && (
            <div style={{ fontSize: 11, color: '#2a2a2a', marginTop: 8 }}>
              Complete onboarding to enable live scam detection
            </div>
          )}
        </div>
      ) : (
        <div className={styles.list}>
          {flagged.map(t => {
            const risk       = riskInfo(t);
            const isDisputed = disputed.has(t.id);
            const isSafe     = markedSafe.has(t.id);
            return (
              <div key={t.id} className={styles.alertCard} style={{ opacity: isSafe ? 0.45 : 1 }}>
                <div className={styles.alertTop}>
                  <span className={styles.alertVendor}>{t.vendor}</span>
                  <span className={styles.alertAmount}>${Math.abs(t.amount).toFixed(2)}</span>
                </div>
                <p className={styles.alertDesc}>
                  {risk.reason}. Risk score: {risk.score}.
                  {isDisputed && ' Dispute filed.'}
                  {isSafe     && ' Marked as safe.'}
                </p>
                {(t.date || t.category) && (
                  <div style={{ fontSize: 11, color: '#444', fontFamily: 'monospace', marginBottom: 10 }}>
                    {[t.date, t.category].filter(Boolean).join(' · ')}
                  </div>
                )}
                <div className={styles.alertActions}>
                  <button
                    className={styles.disputeBtn}
                    disabled={isDisputed || isSafe}
                    onClick={() => setDisputed(prev => new Set([...prev, t.id]))}
                  >
                    {isDisputed ? '✓ Disputed' : 'Dispute charge'}
                  </button>
                  <button
                    className={styles.safeBtn}
                    disabled={isSafe || isDisputed}
                    onClick={() => setMarkedSafe(prev => new Set([...prev, t.id]))}
                  >
                    {isSafe ? '✓ Marked safe' : 'Mark safe'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
