import { useState, useEffect } from 'react';
import styles from './GoalsAgent.module.css';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export default function GoalsAgent({ userData, agentData, goBack }) {
  const stats   = agentData?.stats ?? {};
  const income  = stats.income      ?? Number(userData?.income) ?? 0;
  const target  = stats.savedTarget ?? 500;
  const saved   = stats.saved       ?? 0;
  const surplus = stats.surplus     ?? 0;
  const savePct   = Math.min(100, Math.round((saved / target) * 100));
  const goal      = userData?.goal  ?? 'Save $500 by June';

  const [tip,        setTip]        = useState('');
  const [loadingTip, setLoadingTip] = useState(true);
  const [animated,   setAnimated]   = useState(false);

  useEffect(() => {
    setTimeout(() => setAnimated(true), 100);
    fetchTip();
  }, []);

  async function fetchTip() {
    try {
      const res  = await fetch(`${API}/api/goals/tip`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ saved, target, income, surplus, goal }),
      });
      const data = await res.json();
      if (data.tip) setTip(data.tip);
    } catch {
      setTip(`You're ${savePct}% there. At your current pace you'll hit $${target} in ${Math.ceil((target - saved) / (surplus || 50))} weeks.`);
    }
    setLoadingTip(false);
  }

  // Project weeks to goal
  const weeksLeft     = surplus > 0 ? Math.ceil((target - saved) / surplus) : null;
  const projectedDate = weeksLeft ? new Date(Date.now() + weeksLeft * 7 * 86400000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;

  // Milestone markers
  const milestones = [
    { pct: 25,  label: 'Quarter way',  reached: savePct >= 25  },
    { pct: 50,  label: 'Halfway',      reached: savePct >= 50  },
    { pct: 75,  label: 'Almost there', reached: savePct >= 75  },
    { pct: 100, label: 'Goal hit! 🎉', reached: savePct >= 100 },
  ];

  return (
    <div className={styles.root}>
      <button className={styles.back} onClick={goBack}>← Back</button>
      <div className={styles.eyebrow}>Goals Agent</div>
      <h1 className={styles.title}>Your progress<span className={styles.dot}>.</span></h1>
      <p className={styles.goalText}>{goal}</p>

      {/* Big progress ring */}
      <div className={styles.ringWrap}>
        <svg width="200" height="200" viewBox="0 0 200 200">
          {/* Track */}
          <circle cx="100" cy="100" r="80" fill="none" stroke="#1a1a1a" strokeWidth="12" />
          {/* Progress */}
          <circle cx="100" cy="100" r="80" fill="none" stroke="#a78bfa" strokeWidth="12"
            strokeDasharray={`${2 * Math.PI * 80}`}
            strokeDashoffset={`${2 * Math.PI * 80 * (1 - (animated ? savePct : 0) / 100)}`}
            strokeLinecap="round"
            transform="rotate(-90 100 100)"
            style={{ transition: 'stroke-dashoffset 1.5s cubic-bezier(0.34,1.56,0.64,1)' }}
          />
          {/* Glow */}
          <circle cx="100" cy="100" r="80" fill="none" stroke="#a78bfa40" strokeWidth="24"
            strokeDasharray={`${2 * Math.PI * 80}`}
            strokeDashoffset={`${2 * Math.PI * 80 * (1 - (animated ? savePct : 0) / 100)}`}
            transform="rotate(-90 100 100)"
            style={{ transition: 'stroke-dashoffset 1.5s cubic-bezier(0.34,1.56,0.64,1)', filter: 'blur(4px)' }}
          />
          {/* Center text */}
          <text x="100" y="88" textAnchor="middle" fill="#e5e5e5" fontSize="32" fontWeight="700" fontFamily="monospace">{savePct}%</text>
          <text x="100" y="110" textAnchor="middle" fill="#555" fontSize="11" fontFamily="monospace">toward goal</text>
          <text x="100" y="128" textAnchor="middle" fill="#a78bfa" fontSize="13" fontWeight="700" fontFamily="monospace">${saved}</text>
        </svg>
      </div>

      {/* Stats row */}
      <div className={styles.statsRow}>
        {[
          ['SAVED',    `$${saved}`,    '#a78bfa'],
          ['TARGET',   `$${target}`,   '#e5e5e5'],
          ['SURPLUS',  `$${surplus}`,  '#4ade80'],
          ['ETA',      projectedDate ?? '—', '#60a5fa'],
        ].map(([l,v,c]) => (
          <div key={l} className={styles.statBox}>
            <div className={styles.statLabel}>{l}</div>
            <div className={styles.statVal} style={{ color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {/* Progress bar with milestones */}
      <div className={styles.milestoneWrap}>
        <div className={styles.milestoneTrack}>
          <div className={styles.milestoneFill} style={{ width: `${animated ? savePct : 0}%`, transition: 'width 1.5s cubic-bezier(0.34,1.56,0.64,1)' }} />
          {milestones.map(m => (
            <div key={m.pct} className={styles.milestoneMark} style={{ left: `${m.pct}%` }}>
              <div className={styles.milestoneCircle} style={{ background: m.reached ? '#a78bfa' : '#1a1a1a', borderColor: m.reached ? '#a78bfa' : '#2a2a2a' }} />
            </div>
          ))}
        </div>
        <div className={styles.milestoneLabels}>
          {milestones.map(m => (
            <div key={m.pct} className={styles.milestoneLabel} style={{ color: m.reached ? '#a78bfa' : '#2a2a2a', left: `${m.pct}%` }}>
              {m.label}
            </div>
          ))}
        </div>
      </div>

      {/* Nemotron tip */}
      <div className={styles.tipBox}>
        <div className={styles.tipHeader}>
          <span style={{ color: '#a78bfa' }}>✦</span>
          <span className={styles.tipTitle}>Fin's take</span>
          {loadingTip && <span className={styles.tipLoading}>⟳ Nemotron thinking...</span>}
        </div>
        {tip && <p className={styles.tipText}>{tip}</p>}
        {!tip && !loadingTip && (
          <p className={styles.tipText}>
            You're {savePct}% toward your goal. {surplus > 0 ? `Investing your $${surplus} surplus weekly gets you there faster.` : 'Focus on reducing spending to free up more each month.'}
          </p>
        )}
      </div>

      {/* Weekly projection */}
      {weeksLeft && weeksLeft > 0 && (
        <div className={styles.projBox}>
          <div className={styles.projLabel}>AT YOUR CURRENT PACE</div>
          <div className={styles.projValue}>
            Hit goal in <span style={{ color: '#a78bfa' }}>{weeksLeft} weeks</span>
            {projectedDate && <> · <span style={{ color: '#4ade80' }}>{projectedDate}</span></>}
          </div>
          {surplus > 0 && (
            <div className={styles.projSub}>Investing your ${surplus} surplus weekly accelerates this by ~{Math.ceil(weeksLeft * 0.2)} weeks</div>
          )}
        </div>
      )}
    </div>
  );
}
