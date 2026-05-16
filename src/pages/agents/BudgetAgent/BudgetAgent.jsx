import { useState, useEffect } from 'react';
import styles from './BudgetAgent.module.css';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

const COLORS = {
  Food: '#4ade80', Subscriptions: '#f59e0b', Shopping: '#60a5fa',
  Transport: '#a78bfa', Education: '#f472b6', Unknown: '#ef4444', Other: '#6b7280',
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildCategoriesFromTransactions(transactions) {
  const spendMap = {};
  transactions.forEach(t => {
    if (t.amount < 0) {
      const cat = t.category ?? 'Other';
      spendMap[cat] = (spendMap[cat] ?? 0) + Math.abs(t.amount);
    }
  });
  return Object.entries(spendMap).map(([name, spent]) => ({
    name,
    spent:  parseFloat(spent.toFixed(2)),
    budget: Math.round(spent * 1.15 / 5) * 5,
    over:   false,
  }));
}

// Split transactions by calendar week (ISO week relative to today)
function buildWeeklySpending(transactions) {
  const now       = new Date();
  const dayOfWeek = now.getDay(); // 0=Sun
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - dayOfWeek);
  weekStart.setHours(0, 0, 0, 0);

  const lastWeekStart = new Date(weekStart);
  lastWeekStart.setDate(weekStart.getDate() - 7);

  const thisWeek = {};
  const lastWeek = {};

  transactions.forEach(t => {
    if (t.amount >= 0) return;
    const txDate = t.date ? new Date(t.date) : null;
    const cat    = t.category ?? 'Other';
    const amt    = Math.abs(t.amount);

    if (!txDate) {
      // undated — count as this week (demo data)
      thisWeek[cat] = (thisWeek[cat] ?? 0) + amt;
      return;
    }

    if (txDate >= weekStart) {
      thisWeek[cat] = (thisWeek[cat] ?? 0) + amt;
    } else if (txDate >= lastWeekStart) {
      lastWeek[cat] = (lastWeek[cat] ?? 0) + amt;
    }
  });

  return { thisWeek, lastWeek };
}

function enrichCategories(rawCategories, weeklyData) {
  const { thisWeek } = weeklyData;
  return rawCategories.map(c => {
    // For demo transactions without dates, fall back to spending/4 (monthly÷4)
    const weeklySpent  = parseFloat((thisWeek[c.name] ?? (c.spent / 4)).toFixed(2));
    const weeklyBudget = c.budget ? Math.round(c.budget / 4) : Math.round(weeklySpent * 0.95);
    return {
      ...c,
      weeklySpent,
      weeklyBudget: Math.max(weeklyBudget, 5),
      over: weeklySpent > Math.max(weeklyBudget, 5),
      color: COLORS[c.name] ?? COLORS.Other,
    };
  });
}

function trendLabel(trend) {
  if (!trend) return null;
  if (trend.direction === 'new') return { text: 'new this week', color: '#60a5fa' };
  if (trend.direction === 'flat') return null;
  const sign  = trend.direction === 'up' ? '+' : '';
  const color = trend.direction === 'up' ? '#ef4444' : '#4ade80';
  return { text: `${sign}${trend.deltaPct}% vs last week`, color };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function BudgetAgent({ userData, agentData, goBack }) {
  const transactions = agentData?.transactions ?? [];
  const weeklyData   = buildWeeklySpending(transactions);
  const rawCategories = agentData?.budgetCategories?.length
    ? agentData.budgetCategories
    : buildCategoriesFromTransactions(transactions);

  const [categories,   setCategories]   = useState(enrichCategories(rawCategories, weeklyData));
  const [reasoning,    setReasoning]    = useState('');
  const [loadingAI,    setLoadingAI]    = useState(false);
  const [editing,      setEditing]      = useState(null);
  const [editVal,      setEditVal]      = useState('');
  const [feedback,     setFeedback]     = useState('');
  const [rebalancing,  setRebalancing]  = useState(false);
  const [approved,     setApproved]     = useState(false);
  const [activeSlice,  setActiveSlice]  = useState(null);
  const [view,         setView]         = useState('chart');
  const [trends,       setTrends]       = useState({});
  const [history,      setHistory]      = useState([]);

  const userId = userData?.userId ?? agentData?.userId ?? 'demo';

  useEffect(() => {
    if (categories.length > 0) {
      fetchReasoning(categories);
      saveSnapshot(categories);
    }
  }, []);

  async function saveSnapshot(cats) {
    try {
      const res = await fetch(`${API}/api/budget/snapshot`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ userId, categories: cats }),
      });
      const data = await res.json();
      if (data.ok) {
        setTrends(data.trends ?? {});
      }
    } catch {}

    // Also fetch full history for trend tab
    try {
      const res  = await fetch(`${API}/api/budget/history/${userId}`);
      const data = await res.json();
      if (data.ok) {
        setHistory(data.history ?? []);
        setTrends(prev => ({ ...prev, ...(data.trends ?? {}) }));
      }
    } catch {}
  }

  async function fetchReasoning(cats) {
    setLoadingAI(true);
    try {
      const res  = await fetch(`${API}/api/budget/reasoning`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories: cats.map(c => ({ name: c.name, weeklySpent: c.weeklySpent, weeklyBudget: c.weeklyBudget, monthlySpent: c.spent })),
          monthlyIncome: agentData?.stats?.income  ?? Number(userData?.income) ?? 1200,
          savingsTarget: agentData?.stats?.savedTarget ?? 500,
          goal:          userData?.goal ?? 'save',
          isWeekly:      true,
        }),
      });
      const data = await res.json();
      if (data.reasoning) setReasoning(data.reasoning);
    } catch {}
    setLoadingAI(false);
  }

  async function handleRebalance() {
    if (!feedback.trim()) return;
    setRebalancing(true);
    try {
      const res  = await fetch(`${API}/api/budget/rebalance`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories: categories.map(c => ({ name: c.name, weeklySpent: c.weeklySpent, weeklyBudget: c.weeklyBudget })),
          feedback,
          monthlyIncome: agentData?.stats?.income ?? 1200,
          savingsTarget: agentData?.stats?.savedTarget ?? 500,
          goal:          userData?.goal ?? 'save',
        }),
      });
      const data = await res.json();
      if (data.categories) {
        const updated = categories.map(c => {
          const upd = data.categories.find(u => u.name === c.name);
          return upd ? { ...c, weeklyBudget: upd.weeklyBudget, over: c.weeklySpent > upd.weeklyBudget } : c;
        });
        setCategories(updated);
        setReasoning(data.reasoning ?? reasoning);
        setFeedback('');
      }
    } catch {}
    setRebalancing(false);
  }

  function startEdit(cat) { setEditing(cat.name); setEditVal(String(cat.weeklyBudget)); }
  function saveEdit(name) {
    const val = parseFloat(editVal);
    if (!isNaN(val) && val > 0) {
      setCategories(prev => prev.map(c => c.name === name ? { ...c, weeklyBudget: val, over: c.weeklySpent > val } : c));
    }
    setEditing(null);
  }

  const pieData     = categories.filter(c => c.weeklySpent > 0).map(c => ({ name: c.name, value: c.weeklySpent, budget: c.weeklyBudget, color: COLORS[c.name] ?? COLORS.Other }));
  const totalWeekly = categories.reduce((s, c) => s + c.weeklySpent, 0);
  const totalBudget = categories.reduce((s, c) => s + c.weeklyBudget, 0);
  const overCount   = categories.filter(c => c.over).length;

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    const t = trendLabel(trends[d.name]);
    return (
      <div style={{ background: '#111', border: `1px solid ${d.color}`, borderRadius: 8, padding: '10px 14px', fontFamily: 'monospace' }}>
        <div style={{ color: d.color, fontWeight: 700 }}>{d.name}</div>
        <div style={{ fontSize: 12 }}>This week: <span style={{ color: d.color }}>${d.value.toFixed(2)}</span></div>
        <div style={{ fontSize: 12 }}>Weekly limit: <span style={{ color: '#666' }}>${d.budget}</span></div>
        {t && <div style={{ fontSize: 11, color: t.color, marginTop: 2 }}>{t.text}</div>}
        {d.value > d.budget && <div style={{ fontSize: 11, color: '#ef4444' }}>⚠ ${(d.value - d.budget).toFixed(2)} over</div>}
      </div>
    );
  };

  const hasTrends = Object.keys(trends).length > 0;

  return (
    <div className={styles.root}>
      <button className={styles.back} onClick={goBack}>← Back</button>
      <div className={styles.eyebrow}>Budget Agent</div>
      <h1 className={styles.title}>Your weekly budget<span className={styles.dot}>.</span></h1>

      {loadingAI && <div style={{ color: '#444', fontSize: 12, marginBottom: 12, fontFamily: 'monospace' }}>⟳ Nemotron analyzing your spending patterns…</div>}
      {reasoning && (
        <div style={{ background: '#0d1a0d', border: '1px solid #1a2e1a', borderRadius: 10, padding: '12px 16px', marginBottom: 20, display: 'flex', gap: 10 }}>
          <span style={{ color: '#4ade80', flexShrink: 0, marginTop: 2 }}>✦</span>
          <span style={{ fontSize: 13, color: '#888', lineHeight: 1.7, fontFamily: 'monospace' }}>{reasoning}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        {[
          ['THIS WEEK',    `$${totalWeekly.toFixed(0)}`,  '#e5e5e5'],
          ['WEEKLY LIMIT', `$${totalBudget.toFixed(0)}`,  '#4ade80'],
          ['OVER LIMIT',   `${overCount} ${overCount === 1 ? 'cat' : 'cats'}`, overCount > 0 ? '#ef4444' : '#4ade80'],
          ['REMAINING',    `$${Math.max(0, totalBudget - totalWeekly).toFixed(0)}`, '#60a5fa'],
        ].map(([l, v, c]) => (
          <div key={l} style={{ background: '#0d0d0d', border: '1px solid #1a1a1a', borderRadius: 8, padding: '10px 14px', flex: 1, minWidth: 80 }}>
            <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 3 }}>{l}</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: c }}>{v}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid #141414', marginBottom: 20, fontFamily: 'monospace' }}>
        {[['chart','Chart'],['list','Edit'],['trends','Trends'],['feedback','Adjust']].map(([k,l]) => (
          <button key={k} onClick={() => setView(k)} style={{
            padding: '8px 16px', background: 'none', border: 'none',
            color: view === k ? '#4ade80' : '#3a3a3a', cursor: 'pointer', fontSize: 12,
            borderBottom: view === k ? '2px solid #4ade80' : '2px solid transparent',
          }}>{l}</button>
        ))}
      </div>

      {/* CHART */}
      {view === 'chart' && (
        <div className={styles.chartPanel}>
          <div className={styles.ringStage}>
            <div className={styles.ringGlow} />
            <ResponsiveContainer width="100%" height={320}>
              <PieChart>
                <defs>
                  <filter id="budgetGlow" x="-40%" y="-40%" width="180%" height="180%">
                    <feGaussianBlur stdDeviation="5" result="blur" />
                    <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                  </filter>
                </defs>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={88} outerRadius={106}
                  paddingAngle={2} cornerRadius={10} dataKey="value" stroke="none"
                  filter="url(#budgetGlow)"
                  onMouseEnter={(_, i) => setActiveSlice(i)}
                  onMouseLeave={() => setActiveSlice(null)}>
                  {pieData.map((entry, i) => (
                    <Cell key={entry.name} fill={entry.color}
                      opacity={activeSlice === null || activeSlice === i ? 1 : 0.28} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className={styles.ringCenter}>
              <div className={styles.ringValue}>${totalWeekly.toFixed(0)}</div>
              <div className={styles.ringLabel}>spent this week</div>
              <div className={overCount > 0 ? styles.ringStatusDanger : styles.ringStatusOk}>
                {overCount > 0 ? `${overCount} over limit` : 'on track'}
              </div>
            </div>
          </div>

          <div className={styles.budgetLegendGrid}>
            {categories.filter(c => c.weeklySpent > 0).map(c => {
              const pct = Math.min(100, (c.weeklySpent / c.weeklyBudget) * 100);
              const tr  = trendLabel(trends[c.name]);
              return (
                <div key={c.name}
                  className={`${styles.budgetLegendCard} ${c.over ? styles.legendCardOver : ''}`}
                  onMouseEnter={() => setActiveSlice(pieData.findIndex(p => p.name === c.name))}
                  onMouseLeave={() => setActiveSlice(null)}>
                  <div className={styles.legendTopline}>
                    <span className={styles.legendDot} style={{ background: COLORS[c.name] ?? COLORS.Other }} />
                    <span className={styles.legendName}>{c.name}</span>
                    <span className={styles.legendAmount} style={{ color: COLORS[c.name] ?? COLORS.Other }}>${c.weeklySpent.toFixed(2)}</span>
                  </div>
                  <div className={styles.legendMeta}>
                    <span>${c.weeklyBudget}/wk limit</span>
                    <span>{Math.round((c.weeklySpent / c.weeklyBudget) * 100)}% used</span>
                  </div>
                  <div className={styles.legendTrack}>
                    <div className={styles.legendFill}
                      style={{ width: `${pct}%`, background: c.over ? '#ef4444' : (COLORS[c.name] ?? COLORS.Other) }} />
                  </div>
                  {tr && <div style={{ fontSize: 10, color: tr.color, marginTop: 3, fontFamily: 'monospace' }}>{tr.text}</div>}
                  {c.over && <div className={styles.legendOver}>${(c.weeklySpent - c.weeklyBudget).toFixed(2)} over</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* EDIT */}
      {view === 'list' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ fontSize: 12, color: '#555', fontFamily: 'monospace', marginBottom: 4 }}>Tap any limit to edit. Nemotron set these from your spending habits.</p>
          {categories.map(c => {
            const tr = trendLabel(trends[c.name]);
            return (
              <div key={c.name} style={{ background: '#0d0d0d', border: `1px solid ${c.over ? '#ef444440' : '#1a1a1a'}`, borderRadius: 10, padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <div style={{ width: 9, height: 9, borderRadius: '50%', background: COLORS[c.name] ?? '#666', flexShrink: 0 }} />
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 700, fontFamily: 'monospace' }}>{c.name}</span>
                  {tr && <span style={{ fontSize: 10, color: tr.color, fontFamily: 'monospace' }}>{tr.text}</span>}
                  {c.over && <span style={{ fontSize: 10, color: '#ef4444', border: '1px solid #ef444440', padding: '2px 6px', borderRadius: 4 }}>over</span>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 9, color: '#444', marginBottom: 2 }}>SPENT THIS WEEK</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: COLORS[c.name] ?? '#888' }}>${c.weeklySpent.toFixed(2)}</div>
                  </div>
                  <div style={{ fontSize: 18, color: '#2a2a2a' }}>→</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 9, color: '#444', marginBottom: 2 }}>WEEKLY LIMIT</div>
                    {editing === c.name ? (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ color: '#4ade80' }}>$</span>
                        <input type="number" value={editVal} onChange={e => setEditVal(e.target.value)}
                          onKeyDown={e => e.key === 'Enter' && saveEdit(c.name)} autoFocus
                          style={{ width: 70, background: '#111', border: '1px solid #4ade80', borderRadius: 4, color: '#fff', padding: '4px 6px', fontSize: 15, fontFamily: 'monospace' }} />
                        <button onClick={() => saveEdit(c.name)} style={{ background: '#4ade80', color: '#000', border: 'none', borderRadius: 4, padding: '4px 8px', fontWeight: 700, cursor: 'pointer', fontSize: 11 }}>✓</button>
                        <button onClick={() => setEditing(null)} style={{ background: 'none', border: '1px solid #2a2a2a', color: '#555', borderRadius: 4, padding: '4px 6px', cursor: 'pointer', fontSize: 11 }}>✕</button>
                      </div>
                    ) : (
                      <button onClick={() => startEdit(c)} style={{ fontSize: 18, fontWeight: 700, color: '#fff', background: 'none', border: '1px solid #2a2a2a', borderRadius: 6, padding: '2px 10px', cursor: 'pointer', fontFamily: 'monospace' }}>
                        ${c.weeklyBudget}<span style={{ fontSize: 10, color: '#555' }}>/wk ✎</span>
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ height: 5, background: '#1a1a1a', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${Math.min(100, (c.weeklySpent / c.weeklyBudget) * 100)}%`, background: c.over ? '#ef4444' : (c.weeklySpent / c.weeklyBudget > 0.8 ? '#f59e0b' : COLORS[c.name] ?? '#4ade80'), borderRadius: 3, transition: 'width 0.5s' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                  <span style={{ fontSize: 10, color: '#444' }}>{Math.round((c.weeklySpent / c.weeklyBudget) * 100)}% used</span>
                  <span style={{ fontSize: 10, color: c.over ? '#ef4444' : '#444' }}>
                    {c.over ? `$${(c.weeklySpent - c.weeklyBudget).toFixed(2)} over` : `$${(c.weeklyBudget - c.weeklySpent).toFixed(2)} left`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TRENDS */}
      {view === 'trends' && (
        <div>
          {!hasTrends || history.length < 2 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#333', fontFamily: 'monospace' }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>◈</div>
              <div>Trend data builds up over multiple agent runs</div>
              <div style={{ fontSize: 11, color: '#2a2a2a', marginTop: 4 }}>Come back after the next run to see week-over-week changes</div>
              <div style={{ fontSize: 10, color: '#1a1a1a', marginTop: 2 }}>{history.length} snapshot{history.length !== 1 ? 's' : ''} saved</div>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 12 }}>
                WEEK-OVER-WEEK · {history.length} snapshots · comparing last 2 weeks
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {Object.entries(trends).sort(([, a], [, b]) => Math.abs(b.deltaPct ?? 0) - Math.abs(a.deltaPct ?? 0)).map(([cat, tr]) => {
                  const color = COLORS[cat] ?? COLORS.Other;
                  const label = trendLabel(tr);
                  const barW  = Math.min(100, Math.abs(tr.deltaPct ?? 0));
                  return (
                    <div key={cat} style={{ background: '#0d0d0d', border: `1px solid #1a1a1a`, borderRadius: 10, padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <div style={{ width: 9, height: 9, borderRadius: '50%', background: color }} />
                        <span style={{ flex: 1, fontFamily: 'monospace', fontSize: 13, fontWeight: 700 }}>{cat}</span>
                        {label && <span style={{ fontSize: 11, color: label.color, fontFamily: 'monospace', fontWeight: 700 }}>{label.text}</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 16, marginBottom: tr.previous > 0 ? 8 : 0 }}>
                        <div>
                          <div style={{ fontSize: 9, color: '#444', marginBottom: 2 }}>THIS WEEK</div>
                          <div style={{ fontSize: 16, fontWeight: 700, color, fontFamily: 'monospace' }}>${tr.current.toFixed(2)}</div>
                        </div>
                        {tr.previous > 0 && (
                          <div>
                            <div style={{ fontSize: 9, color: '#444', marginBottom: 2 }}>LAST WEEK</div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: '#555', fontFamily: 'monospace' }}>${tr.previous.toFixed(2)}</div>
                          </div>
                        )}
                        {tr.delta !== 0 && (
                          <div>
                            <div style={{ fontSize: 9, color: '#444', marginBottom: 2 }}>CHANGE</div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: tr.direction === 'up' ? '#ef4444' : '#4ade80', fontFamily: 'monospace' }}>
                              {tr.direction === 'up' ? '+' : ''}{tr.delta < 0 ? '-' : ''}${Math.abs(tr.delta).toFixed(2)}
                            </div>
                          </div>
                        )}
                      </div>
                      {tr.previous > 0 && (
                        <div style={{ height: 4, background: '#1a1a1a', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${barW}%`, background: tr.direction === 'up' ? '#ef4444' : '#4ade80', borderRadius: 2 }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {history.length > 0 && (
                <div style={{ marginTop: 16, fontSize: 10, color: '#2a2a2a', fontFamily: 'monospace', textAlign: 'center' }}>
                  Snapshots: {history.map(h => h.weekLabel).join(' · ')}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ADJUST */}
      {view === 'feedback' && (
        <div>
          <p style={{ fontSize: 13, color: '#888', fontFamily: 'monospace', lineHeight: 1.7, marginBottom: 16 }}>
            Tell Fin about your priorities and it will adjust your weekly budgets in real time.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            {['I actually need Netflix for school', 'I want to spend less on food delivery', 'Coffee is important to me, keep that budget', 'I have a big purchase coming up this week'].map(s => (
              <button key={s} onClick={() => setFeedback(s)} style={{ textAlign: 'left', padding: '10px 14px', background: feedback === s ? '#0d1a0d' : '#0d0d0d', border: `1px solid ${feedback === s ? '#4ade80' : '#1a1a1a'}`, borderRadius: 8, color: feedback === s ? '#4ade80' : '#666', fontSize: 12, cursor: 'pointer', fontFamily: 'monospace' }}>
                {s}
              </button>
            ))}
          </div>
          <textarea value={feedback} onChange={e => setFeedback(e.target.value)}
            placeholder="Or type your own priority…"
            style={{ width: '100%', background: '#0d0d0d', border: '1px solid #2a2a2a', borderRadius: 8, color: '#fff', padding: '12px 14px', fontSize: 13, fontFamily: 'monospace', resize: 'none', height: 80, boxSizing: 'border-box' }} />
          <button onClick={handleRebalance} disabled={!feedback.trim() || rebalancing}
            style={{ width: '100%', marginTop: 10, padding: 14, background: rebalancing ? '#1a2e1a' : '#4ade80', color: rebalancing ? '#4ade80' : '#000', border: rebalancing ? '1px solid #4ade80' : 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'monospace', opacity: !feedback.trim() ? 0.5 : 1 }}>
            {rebalancing ? '⟳ Nemotron rebalancing…' : 'Adjust My Budget →'}
          </button>
          {!feedback.trim() && <p style={{ fontSize: 11, color: '#333', marginTop: 6, fontFamily: 'monospace', textAlign: 'center' }}>Select or type a priority above</p>}
        </div>
      )}

      <button onClick={() => setApproved(true)}
        style={{ width: '100%', marginTop: 24, padding: 14, background: approved ? '#1a2e1a' : '#4ade80', color: approved ? '#4ade80' : '#000', border: approved ? '1px solid #4ade80' : 'none', borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'monospace', transition: 'all 0.2s' }}>
        {approved ? '✓ Budget Approved' : 'Approve Weekly Budget →'}
      </button>
    </div>
  );
}
