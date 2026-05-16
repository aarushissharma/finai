import { useState, useEffect } from 'react';
import styles from './Dashboard.module.css';
import { STATS } from '../../data/fixtures';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export default function Dashboard({ userData, agentData, goTo }) {
  const [loaded,   setLoaded]   = useState(false);
  const [liveLog,  setLiveLog]  = useState(null);

  useEffect(() => {
    setTimeout(() => setLoaded(true), 100);
    // Pull live audit log for the ticker — fall back to agentData on error
    fetch(`${API}/api/audit-log`)
      .then(r => r.json())
      .then(data => {
        if (data.log?.length) {
          const ICONS = { fin: '◈', ScamShield: '⬡', Budget: '◈', Invest: '↗', policy: '🛡', Coach: '⟳' };
          setLiveLog(data.log.map(e => ({
            id:    e.id,
            icon:  ICONS[e.agent] ?? '◈',
            agent: e.agent,
            msg:   e.action || e.thought,
            time:  e.time,
          })));
        }
      })
      .catch(() => {});
  }, []);

  const stats    = agentData?.stats    ?? STATS;
  const agentLog = liveLog ?? agentData?.agentLog ?? [];
  const txns     = agentData?.transactions ?? [];
  const flagged  = txns.filter(t => t.suspicious);
  const subs     = txns.filter(t => t.category === 'Subscriptions' && t.amount < 0);
  const subTotal = Math.abs(subs.reduce((s,t) => s + t.amount, 0)).toFixed(0);
  const savePct  = Math.min(100, Math.round((stats.saved / stats.savedTarget) * 100));
  const live     = agentData?.usingLiveData;

  const AGENT_CARDS = [
    {
      id:       'budget',
      label:    'Budget',
      icon:     '◈',
      aura:     'green',
      stat:     `$${Math.round(stats.spent)}`,
      statSub:  'spent this month',
      detail:   agentData
        ? `Nemotron set budgets across ${agentData.budgetCategories?.length ?? 0} categories from your $${stats.savedTarget} goal`
        : 'Your plan is on track. Subscriptions are over — tap to review.',
      status:   agentData?.budgetCategories?.some(c => c.over) ? 'needs review' : 'on track',
      statusOk: !agentData?.budgetCategories?.some(c => c.over),
    },
    {
      id:       'bills',
      label:    'Insights',
      icon:     '◎',
      aura:     'orange',
      stat:     `${subs.length || 6}`,
      statSub:  'patterns detected',
      detail:   `${subs.length || 6} subscriptions — $${subTotal || 114}/mo. Fin noticed patterns without being asked.`,
      status:   'needs review',
      statusOk: false,
    },
    {
      id:       'invest',
      label:    'Invest',
      icon:     '↗',
      aura:     'blue',
      stat:     `$${stats.surplus}`,
      statSub:  'surplus available',
      detail:   stats.surplus > 0
        ? `Fin found $${stats.surplus} ready to move — Nemotron recommends SPY`
        : 'No surplus this month — focus on savings goal.',
      status:   stats.surplus > 0 ? 'action ready' : 'on track',
      statusOk: stats.surplus > 0,
    },
    {
      id:       'goals',
      label:    'Goals',
      icon:     '◎',
      aura:     'purple',
      stat:     `${savePct}%`,
      statSub:  'toward your goal',
      detail:   `Save $${stats.savedTarget} — $${stats.saved} saved so far. ${savePct >= 50 ? 'More than halfway there.' : 'Keep going.'}`,
      status:   savePct >= 100 ? 'achieved!' : 'on track',
      statusOk: true,
    },
    {
      id:       'scam',
      label:    'Scam Shield',
      icon:     '⬡',
      aura:     'red',
      stat:     `${flagged.length || (agentData ? 0 : 1)}`,
      statSub:  'alert active',
      detail:   flagged.length > 0
        ? `${flagged[0].vendor} flagged — $${Math.abs(flagged[0].amount).toFixed(2)} charge needs review`
        : agentData ? 'All transactions verified clean' : 'XFER-9921 LLC flagged — $47.00 needs review',
      status:   flagged.length > 0 ? `${flagged.length} alert` : 'clear',
      statusOk: flagged.length === 0,
    },
    {
      id:       'coach',
      label:    'Fin is Thinking',
      icon:     '⟳',
      aura:     'neutral',
      stat:     'Live',
      statSub:  'agent reasoning',
      detail:   'Watch Nemotron reason through your finances in real time — every tool call visible.',
      status:   'ready',
      statusOk: true,
    },
  ];

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className={styles.root}>
      <header className={styles.topbar}>
        <div className={styles.logo}>fin<span className={styles.logoDot}>.</span></div>
        <div className={styles.greeting}>
          {greeting()}{userData?.income ? ` · $${parseInt(userData.income).toLocaleString()}/mo` : ''}
          {live && <span style={{ color: '#4ade80', marginLeft: 8, fontSize: 11 }}>● live</span>}
        </div>
        <div className={styles.agentPill}>
          <span className={styles.agentPillDot} />
          6 agents active
        </div>
      </header>

      <div className={`${styles.hero} ${loaded ? styles.heroLoaded : ''}`}>
        <h1 className={styles.heroTitle}>
          {userData?.goal
            ? <>Your goal: <span className={styles.heroAccent}>{userData.goal}</span></>
            : <>Here's what Fin is doing<span className={styles.heroAccent}>.</span></>}
        </h1>
        <p className={styles.heroSub}>Tap any agent to review its plan and take action.</p>
      </div>

      <div className={`${styles.grid} ${loaded ? styles.gridLoaded : ''}`}>
        {AGENT_CARDS.map((card, i) => (
          <AgentCard key={card.id} card={card} index={i} onClick={() => goTo(card.id, agentData)} />
        ))}
      </div>

      <div className={styles.ticker}>
        <span className={styles.tickerDot} />
        <span className={styles.tickerLabel}>Live —</span>
        <div className={styles.tickerScroll}>
          {agentLog.map(log => (
            <span key={log.id} className={styles.tickerItem}>
              {log.icon} {log.agent}: {log.msg}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function AgentCard({ card, onClick, index }) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      className={`${styles.card} ${styles[`aura-${card.aura}`]}`}
      style={{ animationDelay: `${index * 0.07}s` }}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className={`${styles.cardGlow} ${hovered ? styles.cardGlowVisible : ''}`} />
      <div className={styles.cardTop}>
        <div className={styles.cardIcon}>{card.icon}</div>
        <div className={`${styles.cardStatus} ${card.statusOk ? styles.statusOk : styles.statusWarn}`}>
          {card.status}
        </div>
      </div>
      <div className={styles.cardStat}>{card.stat}</div>
      <div className={styles.cardStatSub}>{card.statSub}</div>
      <p className={styles.cardDetail}>{card.detail}</p>
      <div className={`${styles.cardCta} ${hovered ? styles.cardCtaVisible : ''}`}>
        Open {card.label} →
      </div>
    </button>
  );
}
