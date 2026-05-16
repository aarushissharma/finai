import { useState, useEffect } from 'react';
import styles from './InvestAgent.module.css';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from 'recharts';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

const OPTIONS = [
  { symbol: 'SPY',     name: 'S&P 500 ETF',    type: 'ETF',    riskLevel: 2, color: '#4ade80', emoji: '📈' },
  { symbol: 'QQQ',     name: 'Nasdaq-100 ETF', type: 'ETF',    riskLevel: 3, color: '#60a5fa', emoji: '💻' },
  { symbol: 'BTC/USD', name: 'Bitcoin',        type: 'Crypto', riskLevel: 5, color: '#f59e0b', emoji: '₿'  },
  { symbol: 'AAPL',    name: 'Apple Inc.',     type: 'Stock',  riskLevel: 2, color: '#a78bfa', emoji: '🍎' },
];

function buildCurve(principal, riskLevel) {
  const annual = { 2: 0.10, 3: 0.15, 5: 0.45 }[riskLevel] ?? 0.10;
  const vol    = { 2: 0.04, 3: 0.09, 5: 0.32 }[riskLevel] ?? 0.05;
  const labels = ['Now','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','1yr'];
  const pts    = [{ month: 0, value: principal, label: 'Now' }];
  let v = principal;
  for (let i = 1; i <= 12; i++) {
    v = v * (1 + (annual / 12) * (1 + Math.sin(i * riskLevel * 1.3) * vol * 0.4));
    pts.push({ month: i, value: parseFloat(v.toFixed(2)), label: labels[i] });
  }
  const final = pts[12].value;
  return { points: pts, finalValue: parseFloat(final.toFixed(2)), totalGain: parseFloat((final - principal).toFixed(2)), totalGainPct: parseFloat(((final - principal) / principal * 100).toFixed(1)) };
}

function calcRealSurplus(agentData) {
  if (!agentData) return 0;
  const { stats, transactions } = agentData;
  if (stats?.surplus != null) return stats.surplus;
  if (!transactions?.length) return 0;
  const income = transactions.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const spent  = transactions.filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  return Math.max(0, Math.round(income - spent - (stats?.savedTarget ?? 500)));
}

export default function InvestAgent({ userData, agentData, goBack }) {
  const surplus = calcRealSurplus(agentData);
  const goal    = userData?.goal ?? 'save';

  const [analysis,     setAnalysis]     = useState(null);
  const [selected,     setSelected]     = useState('SPY');
  const [loading,      setLoading]      = useState(true);
  const [executing,    setExecuting]    = useState(false);
  const [tradeResult,  setTradeResult]  = useState(null);
  const [guardrails,   setGuardrails]   = useState([]);
  const [chartOpt,     setChartOpt]     = useState('SPY');
  const [tab,          setTab]          = useState('options');
  const [agentSteps,   setAgentSteps]   = useState([]);
  const [portfolio,    setPortfolio]    = useState(null);
  const [orders,       setOrders]       = useState([]);
  const [portfolioLoading, setPortfolioLoading] = useState(false);

  useEffect(() => { loadAnalysis(); }, [surplus]);

  async function loadAnalysis() {
    setLoading(true);
    setAgentSteps([]);
    addStep('calculate_surplus',
      { income: agentData?.stats?.income, spent: agentData?.stats?.spent, target: agentData?.stats?.savedTarget },
      surplus > 0 ? `$${surplus} investable surplus found` : 'No surplus this month — focus on savings goal'
    );
    try {
      const res  = await fetch(`${API}/api/invest/analysis?surplus=${surplus}&goal=${encodeURIComponent(goal)}`);
      const data = await res.json();
      if (data.ok) {
        addStep('analyze_options', { surplus, goal }, `Nemotron recommends ${data.data?.recommended ?? 'SPY'}`);
        setAnalysis(data.data);
        setSelected(data.data?.recommended ?? 'SPY');
        setChartOpt(data.data?.recommended ?? 'SPY');
      }
    } catch {
      setAnalysis(buildFallback(surplus));
    }
    setLoading(false);
  }

  async function loadPortfolio() {
    setPortfolioLoading(true);
    try {
      const [portRes, ordRes] = await Promise.all([
        fetch(`${API}/api/invest/portfolio`),
        fetch(`${API}/api/invest/orders`),
      ]);
      const portData = await portRes.json();
      const ordData  = await ordRes.json();
      if (portData.ok) setPortfolio(portData.data);
      if (ordData.ok)  setOrders(ordData.orders ?? []);
    } catch (err) {
      console.warn('[Portfolio] fetch failed:', err.message);
    }
    setPortfolioLoading(false);
  }

  useEffect(() => {
    if (tab === 'portfolio') loadPortfolio();
  }, [tab]);

  function addStep(tool, args, result) {
    setAgentSteps(prev => [...prev, {
      id:     Date.now() + Math.random(),
      tool, args, result,
      time:   new Date().toLocaleTimeString('en-US', { hour12: false }),
    }]);
  }

  async function handleInvest() {
    setExecuting(true);
    addStep('check_policy', { amount: surplus, symbol: selected }, 'NemoClaw policy check…');
    try {
      const res  = await fetch(`${API}/api/invest`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ surplus, goal, symbol: selected }),
      });
      const data = await res.json();
      const trade = data.data?.trade ?? data;
      addStep('execute_investment', { symbol: selected, amount: surplus },
        trade.ok ? `✓ Order ${trade.orderId?.slice(0,8)} filled` : `✗ ${trade.reason}`);
      setTradeResult(trade);
      const gRes  = await fetch(`${API}/api/guardrails`);
      const gData = await gRes.json();
      setGuardrails(gData.log ?? []);
      setTab('guardrails');
    } catch (err) {
      addStep('execute_investment', {}, `✗ Error: ${err.message}`);
    }
    setExecuting(false);
  }

  const selOpt    = (analysis?.options ?? OPTIONS).find(o => o.symbol === selected);
  const chartOptD = (analysis?.options ?? OPTIONS).find(o => o.symbol === chartOpt);
  const acColors  = { blocked: '#ef4444', redacted: '#f59e0b', flagged: '#f59e0b', allowed: '#4ade80' };

  return (
    <div className={styles.root}>
      <button className={styles.back} onClick={goBack}>← Back</button>
      <div className={styles.eyebrow}>Invest Agent</div>
      <h1 className={styles.title}>Put your surplus to work<span className={styles.dot}>.</span></h1>

      <div className={styles.summaryGrid}>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Available</div>
          <div className={styles.metricValue}>{surplus > 0 ? `$${surplus}` : '—'}</div>
          <div className={styles.metricSub}>{surplus > 0 ? 'from real transaction math' : 'no surplus this month'}</div>
        </div>
        {analysis?.overallAdvice && (
          <div className={styles.insightCard}>
            <span className={styles.sparkle}>✦</span>
            <span className={styles.insightText}>{analysis.overallAdvice}</span>
          </div>
        )}
      </div>

      {agentSteps.length > 0 && (
        <div className={styles.traceCard}>
          <div className={styles.traceLabel}>Agent decision chain</div>
          {agentSteps.map(step => (
            <div key={step.id} className={styles.traceRow}>
              <span className={styles.traceTime}>{step.time}</span>
              <div>
                <span className={styles.traceTool}>{step.tool}()</span>
                <span className={styles.traceResult}> → {step.result}</span>
              </div>
            </div>
          ))}
          {loading && <div className={styles.loadingText}>⟳ analyze_options() running…</div>}
        </div>
      )}

      <div className={styles.tabs}>
        {[['options','Options'],['chart','Growth'],['portfolio','Portfolio'],['guardrails','NemoClaw']].map(([k,l]) => (
          <button key={k} onClick={() => setTab(k)} className={`${styles.tabButton} ${tab === k ? styles.tabButtonActive : ''}`}>
            {l}
            {k === 'guardrails' && guardrails.length > 0 && <span className={styles.badge}>{guardrails.length}</span>}
          </button>
        ))}
      </div>

      {/* ── OPTIONS ── */}
      {tab === 'options' && (
        <div>
          {loading ? (
            <div className={styles.emptyState}>⟳ Nemotron analyzing options…</div>
          ) : (
            <>
              <div className={styles.optionsGrid}>
                {(analysis?.options ?? OPTIONS.map(o => ({ ...o, analysis: null, projectedGrowth: buildCurve(surplus || 100, o.riskLevel) }))).map(opt => {
                  const a   = opt.analysis ?? {};
                  const pg  = opt.projectedGrowth ?? buildCurve(surplus || 100, opt.riskLevel);
                  const sel = selected === opt.symbol;
                  return (
                    <div key={opt.symbol}
                      onClick={() => { setSelected(opt.symbol); setChartOpt(opt.symbol); }}
                      className={`${styles.optionCard} ${sel ? styles.optionSelected : ''}`}
                      style={{ '--option-color': opt.color }}>
                      {opt.symbol === analysis?.recommended && <div className={styles.pickBadge}>Nemotron Pick</div>}
                      <div className={styles.optionTop}>
                        <span className={styles.optionEmoji}>{opt.emoji}</span>
                        <div>
                          <div className={styles.optionSymbol}>{opt.symbol}</div>
                          <div className={styles.optionName}>{opt.name}</div>
                        </div>
                        <div className={styles.optionType}>{opt.type}</div>
                      </div>
                      <div className={styles.riskRow}>
                        <span className={styles.riskLabel}>Risk</span>
                        {[1,2,3,4,5].map(i => <span key={i} className={`${styles.riskDot} ${i <= opt.riskLevel ? styles.riskDotFilled : ''}`} />)}
                      </div>
                      {a.teachMoment && <div className={styles.optionNote}>"{a.teachMoment}"</div>}
                      <div className={styles.optionFooter}>
                        <span className={styles.smallMuted}>12mo projected</span>
                        <span className={styles.projected}>${pg.finalValue.toFixed(2)} <span className={styles.projectedPct}>+{pg.totalGainPct}%</span></span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selOpt?.analysis?.teachMoment && (
                <div className={styles.teachBox}><span>✦</span><span>{selOpt.analysis.teachMoment}</span></div>
              )}

              {!tradeResult ? (
                <button onClick={handleInvest} disabled={executing || !selected || surplus < 1} className={styles.primaryButton}>
                  {surplus < 1 ? 'No surplus available' : executing ? '⟳ Executing via Alpaca…' : `Invest $${surplus} in ${selOpt?.name ?? selected} →`}
                </button>
              ) : (
                <div className={styles.tradeCard}>
                  <div style={{ fontSize: 30, color: '#4ade80' }}>✓</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#4ade80', margin: '6px 0 10px' }}>Trade Executed</div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 800 }}>{tradeResult.symbol}</span>
                    <span style={{ color: '#4ade80', fontSize: 14 }}>${tradeResult.amount?.toFixed(2)}</span>
                    <span style={{ color: '#666', fontSize: 12, alignSelf: 'center' }}>{tradeResult.status}</span>
                  </div>
                  <div style={{ fontSize: 10, color: '#555' }}>Order {tradeResult.orderId?.slice(0,8)}…</div>
                  {tradeResult.guardrailNote && <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 4 }}>🛡 {tradeResult.guardrailNote}</div>}
                  {tradeResult.paper && <div style={{ fontSize: 10, color: '#555', marginTop: 2 }}>Paper trading — no real money</div>}
                  <button onClick={() => { setTab('portfolio'); loadPortfolio(); }} style={{ marginTop: 12, padding: '8px 16px', background: 'none', border: '1px solid #1a3a1a', color: '#4ade80', borderRadius: 6, fontSize: 12, cursor: 'pointer', fontFamily: 'monospace' }}>
                    View portfolio →
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── GROWTH CHART ── */}
      {tab === 'chart' && (
        <div>
          <div className={styles.chartPicker}>
            {(analysis?.options ?? OPTIONS).map(opt => (
              <button key={opt.symbol} onClick={() => setChartOpt(opt.symbol)}
                className={`${styles.pickerButton} ${chartOpt === opt.symbol ? styles.pickerActive : ''}`}
                style={{ '--option-color': opt.color }}>
                {opt.emoji} {opt.symbol}
              </button>
            ))}
          </div>

          {chartOptD && (() => {
            const pg      = chartOptD.projectedGrowth ?? buildCurve(surplus || 100, chartOptD.riskLevel);
            const ringPct = Math.round(Math.max(8, Math.min((pg.totalGainPct || 0) * 2, 90)));
            return (
              <>
                <div className={styles.chartHero} style={{ '--option-color': chartOptD.color }}>
                  <div className={styles.projectionRing}
                    style={{
                      background: `radial-gradient(circle at center, rgba(8,8,8,0.98) 47%, transparent 49%), conic-gradient(${chartOptD.color} 0 ${ringPct}%, rgba(255,255,255,0.08) ${ringPct}% 100%)`,
                      boxShadow: `0 0 42px color-mix(in srgb, ${chartOptD.color} 42%, transparent), inset 0 0 0 16px rgba(8,8,8,0.96)`,
                    }}>
                    <div className={styles.projectionCenter}>
                      <div className={styles.projectionLabel}>Projected</div>
                      <div className={styles.projectionValue}>${pg.finalValue.toFixed(0)}</div>
                      <div className={styles.projectionSub}>+{pg.totalGainPct}%</div>
                      <div className={styles.projectionName}>{chartOptD.symbol} · 12mo</div>
                    </div>
                  </div>
                </div>

                <div className={styles.statGrid} style={{ '--option-color': chartOptD.color }}>
                  {[
                    ['Start',     `$${surplus || 100}`,              'var(--text-primary)'],
                    ['Projected', `$${pg.finalValue.toFixed(2)}`,    chartOptD.color],
                    ['Gain',      `+$${pg.totalGain.toFixed(2)}`,    chartOptD.color],
                    ['Return',    `+${pg.totalGainPct}%`,            chartOptD.color],
                  ].map(([l,v,c]) => (
                    <div key={l} className={styles.statCard}>
                      <div className={styles.cardLabel}>{l}</div>
                      <div className={styles.statValue} style={{ color: c }}>{v}</div>
                    </div>
                  ))}
                </div>

                <div className={styles.chartShell} style={{ '--option-color': chartOptD.color }}>
                  <div className={styles.chartHeader}>
                    <div className={styles.chartTitle}>{chartOptD.emoji} {chartOptD.name}</div>
                    <div className={styles.chartSub}>12mo projection of ${surplus || 100}</div>
                  </div>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={pg.points} margin={{ top: 8, right: 18, bottom: 4, left: 6 }}>
                      <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="4 4" />
                      <XAxis dataKey="label" tick={{ fill: 'rgba(255,255,255,0.24)', fontSize: 10 }} />
                      <YAxis tick={{ fill: 'rgba(255,255,255,0.24)', fontSize: 10 }} tickFormatter={v => `$${v.toFixed(0)}`} domain={['auto','auto']} />
                      <Tooltip contentStyle={{ background: '#111', border: `1px solid ${chartOptD.color}55`, borderRadius: 12, fontSize: 11 }} formatter={v => [`$${v.toFixed(2)}`]} />
                      <ReferenceLine y={surplus || 100} stroke="rgba(255,255,255,0.10)" strokeDasharray="3 3" />
                      <Line type="monotone" dataKey="value" stroke={chartOptD.color} strokeWidth={3} dot={false} activeDot={{ r: 5 }} />
                    </LineChart>
                  </ResponsiveContainer>
                  <div className={styles.disclaimer}>* Historical average returns. Not financial advice.</div>
                </div>

                <div className={styles.compareCard}>
                  <div className={styles.traceLabel}>12-month comparison</div>
                  <div className={styles.compareGrid}>
                    {(analysis?.options ?? OPTIONS).map(opt => {
                      const pg2 = (analysis?.options?.find(o => o.symbol === opt.symbol)?.projectedGrowth) ?? buildCurve(surplus || 100, opt.riskLevel);
                      return (
                        <div key={opt.symbol} style={{ '--option-color': opt.color }}>
                          <div className={styles.compareSymbol} style={{ color: opt.color }}>{opt.emoji} {opt.symbol}</div>
                          <div className={styles.compareValue} style={{ color: opt.color }}>${pg2.finalValue.toFixed(0)}</div>
                          <div className={styles.comparePct}>+{pg2.totalGainPct}%</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* ── PORTFOLIO ── */}
      {tab === 'portfolio' && (
        <div>
          {portfolioLoading ? (
            <div className={styles.emptyState}>⟳ Fetching Alpaca portfolio…</div>
          ) : portfolio ? (
            <>
              {/* Account summary */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 20 }}>
                {[
                  ['Portfolio Value', `$${portfolio.portfolioValue?.toFixed(2) ?? '—'}`, '#4ade80'],
                  ['Buying Power',    `$${portfolio.buyingPower?.toFixed(2) ?? '—'}`,    '#60a5fa'],
                ].map(([l,v,c]) => (
                  <div key={l} style={{ background: '#0d0d0d', border: '1px solid #1a1a1a', borderRadius: 8, padding: '12px 14px' }}>
                    <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 4 }}>{l.toUpperCase()}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: c, fontFamily: 'monospace' }}>{v}</div>
                    <div style={{ fontSize: 10, color: '#333', marginTop: 2 }}>Alpaca paper account</div>
                  </div>
                ))}
              </div>

              {/* Positions */}
              <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 10 }}>OPEN POSITIONS</div>
              {portfolio.positions?.length === 0 ? (
                <div style={{ color: '#333', fontFamily: 'monospace', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>
                  No open positions yet. Execute a trade to see them here.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                  {portfolio.positions.map(p => (
                    <div key={p.symbol} style={{ background: '#0d0d0d', border: `1px solid ${p.gainLoss >= 0 ? '#1a3a1a' : '#3a1a1a'}`, borderRadius: 10, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: 14 }}>{p.symbol}</div>
                        <div style={{ fontSize: 10, color: '#444' }}>{p.qty} shares</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 16, fontWeight: 700, color: '#e5e5e5', fontFamily: 'monospace' }}>${p.value?.toFixed(2)}</div>
                        <div style={{ fontSize: 12, color: p.gainLoss >= 0 ? '#4ade80' : '#ef4444', fontFamily: 'monospace' }}>
                          {p.gainLoss >= 0 ? '+' : ''}{p.gainLoss?.toFixed(2)} ({p.gainLossPct >= 0 ? '+' : ''}{p.gainLossPct?.toFixed(2)}%)
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Recent orders */}
              {orders.length > 0 && (
                <>
                  <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 10 }}>RECENT ORDERS</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {orders.slice(0, 5).map(o => (
                      <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: '#0a0a0a', border: '1px solid #141414', borderRadius: 8 }}>
                        <span style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: 13, minWidth: 50 }}>{o.symbol}</span>
                        <span style={{ fontSize: 12, color: '#4ade80', fontFamily: 'monospace' }}>${parseFloat(o.notional || 0).toFixed(2)}</span>
                        <span style={{ fontSize: 10, color: '#444', flex: 1, textAlign: 'right', fontFamily: 'monospace' }}>{o.status}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <button onClick={loadPortfolio} style={{ marginTop: 16, width: '100%', padding: '10px', background: 'none', border: '1px solid #1a1a1a', color: '#444', borderRadius: 8, fontSize: 12, cursor: 'pointer', fontFamily: 'monospace' }}>
                ↺ Refresh
              </button>
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#333', fontFamily: 'monospace' }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>↗</div>
              <div>Could not reach Alpaca</div>
              <div style={{ fontSize: 11, color: '#2a2a2a', marginTop: 4 }}>Check ALPACA_KEY_ID in your .env</div>
              <button onClick={loadPortfolio} style={{ marginTop: 16, padding: '8px 16px', background: 'none', border: '1px solid #2a2a2a', color: '#555', borderRadius: 6, fontSize: 12, cursor: 'pointer', fontFamily: 'monospace' }}>Retry</button>
            </div>
          )}
        </div>
      )}

      {/* ── NEMOCLAW GUARDRAILS ── */}
      {tab === 'guardrails' && (
        <div>
          <div className={styles.guardrailHeader}>
            <span style={{ fontSize: 18 }}>🛡</span>
            <span>NemoClaw Security Layer</span>
          </div>
          {!guardrails.length ? (
            <div className={styles.emptyState}>
              <div style={{ fontSize: 30, marginBottom: 8 }}>🛡</div>
              <div>Execute a trade to see NemoClaw in action</div>
            </div>
          ) : guardrails.map(g => (
            <div key={g.id} className={styles.guardrailCard}>
              <span style={{ fontSize: 17, flexShrink: 0 }}>{g.icon}</span>
              <div style={{ flex: 1 }}>
                <div className={styles.guardrailTitle}>{g.rule?.replace(/_/g,' ')}</div>
                <div className={styles.guardrailText}>{g.reason}</div>
              </div>
              <div className={styles.actionPill} style={{ border: `1px solid ${acColors[g.action] ?? '#333'}`, color: acColors[g.action] }}>{g.action}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function buildFallback(surplus) {
  const s = surplus || 100;
  return {
    options:      OPTIONS.map(o => ({ ...o, analysis: null, projectedGrowth: buildCurve(s, o.riskLevel) })),
    recommended:  'SPY',
    overallAdvice: 'For a savings-first goal, SPY gives broad market exposure with manageable risk.',
    surplus:      s,
  };
}
