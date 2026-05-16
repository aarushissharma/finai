import { useState, useEffect } from 'react';
import styles from './BillsAgent.module.css';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

const INSIGHT_ICONS = {
  recurring:   '↻',
  spike:       '↑',
  pattern:     '◎',
  opportunity: '↗',
  warning:     '⚠',
  milestone:   '★',
};

export default function BillsAgent({ userData, agentData, goBack }) {
  const transactions = agentData?.transactions ?? [];

  const [insights,  setInsights]  = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [streaming, setStreaming] = useState('');
  const [steps,     setSteps]     = useState([]);

  useEffect(() => {
    runInsightAnalysis();
  }, []);

  async function runInsightAnalysis() {
    setLoading(true);
    setSteps([]);
    setInsights([]);

    if (!transactions.length) {
      addStep('scan_transactions()', 'no transactions — complete onboarding first');
      setLoading(false);
      return;
    }

    addStep('scan_transactions()', `scanning ${transactions.length} transactions...`);
    addStep('analyze_with_nemotron()', 'sending to Nemotron for deep analysis...');

    try {
      const res  = await fetch(`${API}/api/insights`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transactions,
          monthlyIncome: agentData?.stats?.income ?? Number(userData?.income) ?? 1200,
          savingsTarget: agentData?.stats?.savedTarget ?? 500,
          goal:          userData?.goal ?? 'save',
        }),
      });
      const data = await res.json();
      if (data.ok && data.insights?.length) {
        addStep('nemotron_insights()', `${data.insights.length} patterns identified`);
        setInsights(data.insights);
      } else {
        addStep('nemotron_insights()', 'no patterns returned');
      }
    } catch {
      addStep('nemotron_insights()', 'API unavailable — check backend');
    }

    setLoading(false);
  }

  function addStep(tool, result) {
    setSteps(prev => [...prev, {
      id:   Date.now() + Math.random(),
      tool, result,
      time: new Date().toLocaleTimeString('en-US', { hour12: false }),
    }]);
  }

  const urgencyColor = { high: '#ef4444', medium: '#f59e0b', low: '#4ade80' };
  const urgencyBorder = { high: '#ef444420', medium: '#f59e0b20', low: '#4ade8020' };

  return (
    <div className={styles.root}>
      <button className={styles.back} onClick={goBack}>← Back</button>
      <div className={styles.eyebrow}>Spending Insights</div>
      <h1 className={styles.title}>What Fin noticed<span className={styles.dot}>.</span></h1>
      <p style={{ fontSize: 13, color: '#555', fontFamily: 'monospace', marginBottom: 20, lineHeight: 1.6 }}>
        Nemotron autonomously scanned your transactions and detected these patterns — without being asked.
      </p>

      {/* Agent reasoning chain */}
      <div style={{ background: '#0a0a0a', border: '1px solid #1a1a1a', borderRadius: 10, padding: '12px 14px', marginBottom: 20 }}>
        <div style={{ fontSize: 9, color: '#333', letterSpacing: '0.18em', marginBottom: 8, fontFamily: 'monospace' }}>NEMOTRON ANALYSIS CHAIN</div>
        {steps.map(step => (
          <div key={step.id} style={{ display: 'flex', gap: 10, marginBottom: 5 }}>
            <span style={{ fontSize: 10, color: '#333', fontFamily: 'monospace', flexShrink: 0 }}>{step.time}</span>
            <span style={{ fontSize: 11, color: '#4ade80', fontFamily: 'monospace' }}>{step.tool}</span>
            <span style={{ fontSize: 11, color: '#555', fontFamily: 'monospace' }}>→ {step.result}</span>
          </div>
        ))}
        {loading && <div style={{ fontSize: 11, color: '#444', fontFamily: 'monospace' }}>⟳ running deeper analysis...</div>}
      </div>

      {/* Insights */}
      {insights.length === 0 && loading ? (
        <div style={{ textAlign: 'center', padding: '40px 0', color: '#444', fontFamily: 'monospace' }}>
          ⟳ Scanning your transactions...
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {insights.map(insight => (
            <div key={insight.id} style={{
              background: '#0d0d0d',
              border: `1px solid ${urgencyBorder[insight.urgency] ?? '#1a1a1a'}`,
              borderLeft: `3px solid ${urgencyColor[insight.urgency] ?? '#4ade80'}`,
              borderRadius: 10, padding: '14px 16px',
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                <span style={{ fontSize: 18, flexShrink: 0 }}>{INSIGHT_ICONS[insight.type] ?? '◎'}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'monospace', color: '#e5e5e5', marginBottom: 4 }}>
                    {insight.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#666', lineHeight: 1.6 }}>{insight.detail}</div>
                </div>
                <div style={{ fontSize: 9, color: urgencyColor[insight.urgency], border: `1px solid ${urgencyColor[insight.urgency]}40`, padding: '2px 7px', borderRadius: 4, textTransform: 'uppercase', letterSpacing: '0.1em', flexShrink: 0 }}>
                  {insight.urgency}
                </div>
              </div>

              {/* Vendor pills */}
              {insight.vendors?.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: insight.action ? 10 : 0 }}>
                  {insight.vendors.map(v => (
                    <span key={v} style={{ fontSize: 10, background: '#1a1a1a', color: '#555', padding: '2px 8px', borderRadius: 12, fontFamily: 'monospace' }}>{v}</span>
                  ))}
                </div>
              )}

              {/* Action */}
              {insight.action && (
                <div style={{ fontSize: 11, color: urgencyColor[insight.urgency], fontFamily: 'monospace', marginTop: 4 }}>
                  → {insight.action}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Summary */}
      {!loading && insights.length > 0 && (
        <div style={{ marginTop: 20, background: '#0d1a0d', border: '1px solid #1e3a1e', borderRadius: 10, padding: '14px 16px', display: 'flex', gap: 10 }}>
          <span style={{ color: '#4ade80', flexShrink: 0 }}>✦</span>
          <span style={{ fontSize: 12, color: '#888', lineHeight: 1.7, fontFamily: 'monospace' }}>
            Fin found {insights.filter(i => i.urgency === 'high').length} urgent issues and {insights.filter(i => i.urgency === 'medium').length} items to watch.
            {insights.find(i => i.type === 'opportunity') ? ` There's also $${insights.find(i => i.type === 'opportunity').amount.toFixed(0)} ready to invest.` : ''}
          </span>
        </div>
      )}
    </div>
  );
}