import { useState, useEffect, useRef } from 'react';
import styles from './Coach.module.css';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

const STAGE_META = {
  thought:     { icon: '◈', color: '#a78bfa', label: 'Reasoning' },
  tool_call:   { icon: '⬡', color: '#60a5fa', label: 'Tool call' },
  observation: { icon: '◎', color: '#4ade80', label: 'Observed' },
  action:      { icon: '✦', color: '#f59e0b', label: 'Action' },
  plaid_data:  { icon: '⬡', color: '#4ade80', label: 'Plaid live' },
  error:       { icon: '✗', color: '#ef4444', label: 'Error' },
};

export default function Coach({ userData, agentData, goBack }) {
  const [steps,      setSteps]    = useState([]);
  const [running,    setRunning]  = useState(false);
  const [done,       setDone]     = useState(false);
  const [crisisMode, setCrisisMode] = useState(false);
  const [statusMsg,  setStatusMsg] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [steps]);

  // ── Trigger crisis scenario then immediately run agent ────────────────────
  async function triggerCrisis() {
    setSteps([]);
    setDone(false);
    setRunning(true);
    setCrisisMode(true);
    setStatusMsg('Loading crisis scenario…');

    try {
      const crisisRes = await fetch(`${API}/api/demo/trigger-crisis`, { method: 'POST' });
      const crisisData = await crisisRes.json();
      setSteps([{
        id:    'crisis-load',
        stage: 'action',
        text:  `Crisis loaded: ${crisisData.scenarios?.length ?? 4} scenarios — suspicious charge, 6 subscriptions, food binge, paycheck`,
      }]);
      setStatusMsg('Running autonomous agent…');
      await runAgentStream('demo', true);
    } catch (err) {
      appendStep({ stage: 'error', text: err.message });
      setRunning(false);
    }
  }

  // ── Normal run with current agentData ────────────────────────────────────
  async function runNormal() {
    setSteps([]);
    setDone(false);
    setCrisisMode(false);
    setRunning(true);
    setStatusMsg('Starting autonomous agent…');
    await runAgentStream(userData?.userId ?? 'demo');
  }

  // ── Core SSE consumer for /api/agent/run ─────────────────────────────────
  async function runAgentStream(userId, useFreshData = false) {
    try {
      const res = await fetch(`${API}/api/agent/run`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          transactions: useFreshData ? [] : (agentData?.transactions ?? []),
        }),
      });

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done: streamDone, value } = await reader.read();
        if (streamDone) break;

        const lines = decoder.decode(value).split('\n').filter(l => l.startsWith('data: '));
        for (const line of lines) {
          try {
            const ev = JSON.parse(line.slice(6));

            if (ev.stage === 'thought') {
              appendStep({ stage: 'thought', text: ev.text, step: ev.step });
            } else if (ev.stage === 'tool_call') {
              appendStep({ stage: 'tool_call', text: `Calling ${ev.tool}(${JSON.stringify(ev.args ?? {})})`, tool: ev.tool, step: ev.step });
            } else if (ev.stage === 'observation') {
              const blocked = ev.result?.allowed === false || ev.result?.summary?.includes('NemoClaw') || ev.result?.blocked;
              appendStep({
                stage:   blocked ? 'nemoclaw' : 'observation',
                text:    blocked
                  ? `🛡 NemoClaw guardrail — ${ev.result?.reason ?? 'action blocked'}`
                  : summarizeObservation(ev.tool, ev.result),
                tool:    ev.tool,
                step:    ev.step,
                blocked,
              });
            } else if (ev.stage === 'action' && ev.final) {
              appendStep({ stage: 'action', text: ev.text });
              setDone(true);
            } else if (ev.stage === 'plaid_data') {
              appendStep({ stage: 'plaid_data', text: `Plaid: fetched ${ev.transactionCount} live transactions across ${ev.balances?.length ?? 0} accounts` });
            } else if (ev.stage === 'error') {
              appendStep({ stage: 'error', text: ev.text ?? ev.error });
            }
          } catch {}
        }
      }
    } catch (err) {
      appendStep({ stage: 'error', text: err.message });
    }
    setRunning(false);
    setStatusMsg('');
  }

  function appendStep(step) {
    setSteps(prev => [...prev, { id: Date.now() + Math.random(), ...step }]);
  }

  function summarizeObservation(tool, result) {
    if (!result) return 'completed';
    if (result.summary) return result.summary;
    if (result.error)   return `Error: ${result.error}`;
    switch (tool) {
      case 'scan_transactions':    return `Scanned — $${result.totalSpent} spent, $${result.totalIncome} income, ${result.subscriptionCount} subscriptions`;
      case 'detect_anomalies':     return `${result.flagged} anomal${result.flagged === 1 ? 'y' : 'ies'} — ${result.action}`;
      case 'rebalance_budget':     return `Adjusted ${Object.keys(result.adjustments ?? {}).length} categories, saves $${result.potentialSavings}`;
      case 'calculate_surplus':    return `Surplus $${result.surplus} (${result.savingsRate} savings rate), $${result.investable} investable`;
      case 'recommend_investment': return `${result.topPick?.symbol} recommended — ${result.topPick?.name}. Excluded: ${result.excluded?.join(', ')}`;
      case 'check_policy':         return result.allowed ? `Allowed — ${result.reason}` : `BLOCKED — ${result.reason}`;
      case 'create_alert':         return `Alert [${result.alert?.severity}]: ${result.alert?.message}`;
      case 'save_memory':          return `Memory saved: ${result.key} = ${JSON.stringify(result.value)}`;
      case 'transfer_money':       return `⛔ ${result.reason}`;
      default:                     return JSON.stringify(result).slice(0, 80);
    }
  }

  const toolCallCount = steps.filter(s => s.stage === 'tool_call').length;

  return (
    <div className={styles.root}>
      <button className={styles.back} onClick={goBack}>← Back</button>
      <div className={styles.eyebrow}>NemoClaw · Autonomous Agent</div>
      <h1 className={styles.title}>Live Nemotron reasoning<span className={styles.dot}>.</span></h1>
      <p style={{ fontSize: 13, color: '#555', fontFamily: 'monospace', marginBottom: 20, lineHeight: 1.6 }}>
        Watch Nemotron reason step-by-step — every tool call, NemoClaw guardrail, and memory reference streamed live.
      </p>

      {/* Action buttons */}
      {!running && (
        <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
          <button onClick={runNormal} style={{
            flex: 1, padding: '12px 16px',
            background: done && !crisisMode ? '#0d1a0d' : '#4ade80',
            color:      done && !crisisMode ? '#4ade80' : '#000',
            border:     done && !crisisMode ? '1px solid #4ade80' : 'none',
            borderRadius: 8, fontSize: 13, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'monospace',
          }}>
            {done && !crisisMode ? '↺ Run Again' : '▶ Start Nemotron Agent'}
          </button>
          <button onClick={triggerCrisis} style={{
            flex: 1, padding: '12px 16px',
            background: crisisMode && done ? '#1a0000' : '#1a0505',
            color:      crisisMode && done ? '#ef4444' : '#ef4444',
            border:     '1px solid #3a0a0a',
            borderRadius: 8, fontSize: 13, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'monospace',
          }}>
            {crisisMode && done ? '↺ Re-trigger Crisis' : '⚡ Trigger Crisis Demo'}
          </button>
        </div>
      )}

      {running && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, padding: '10px 14px', background: '#0a1a0a', border: '1px solid #1e3a1e', borderRadius: 8 }}>
          <span style={{ color: '#4ade80', fontSize: 12 }}>●</span>
          <span style={{ fontSize: 12, color: '#4ade80', fontFamily: 'monospace' }}>
            {statusMsg || 'Nemotron agent running…'}
            {toolCallCount > 0 && ` · ${toolCallCount} tool call${toolCallCount > 1 ? 's' : ''}`}
          </span>
        </div>
      )}

      {/* Reasoning trace */}
      <div style={{ background: '#080808', border: '1px solid #141414', borderRadius: 10, padding: '14px', minHeight: 200, maxHeight: 520, overflowY: 'auto' }}>
        {steps.length === 0 && !running && (
          <div style={{ textAlign: 'center', padding: '40px 0', color: '#333', fontFamily: 'monospace' }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>⟳</div>
            <div>Press Start or Trigger Crisis to watch Nemotron think</div>
            <div style={{ fontSize: 11, color: '#2a2a2a', marginTop: 4 }}>Every tool call, guardrail, and memory reference appears here live</div>
          </div>
        )}

        {steps.map(step => {
          const isNemoClaw = step.stage === 'nemoclaw';
          const meta = isNemoClaw
            ? { icon: '🛡', color: '#f59e0b', label: 'NemoClaw' }
            : STAGE_META[step.stage] ?? { icon: '◈', color: '#555', label: step.stage };

          return (
            <div key={step.id} style={{
              display: 'flex', gap: 10, marginBottom: 10,
              borderLeft: `2px solid ${meta.color}22`,
              paddingLeft: 10,
              background: isNemoClaw ? '#1a100000' : 'transparent',
            }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                  <span style={{ fontSize: 13 }}>{meta.icon}</span>
                  <span style={{ fontSize: 10, fontWeight: 700, color: meta.color, fontFamily: 'monospace', letterSpacing: '0.08em' }}>
                    {meta.label}
                    {step.tool ? ` · ${step.tool}` : ''}
                    {step.step != null ? ` [${step.step}]` : ''}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: isNemoClaw ? '#f59e0b' : '#888', fontFamily: 'monospace', paddingLeft: 20, lineHeight: 1.5 }}>
                  {step.text}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Stats bar */}
      {done && (
        <div style={{ marginTop: 16, background: '#0d1a0d', border: '1px solid #1e3a1e', borderRadius: 10, padding: '14px 16px' }}>
          <div style={{ fontSize: 9, color: '#2a5a2a', letterSpacing: '0.18em', marginBottom: 10, fontFamily: 'monospace' }}>AGENT SUMMARY</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
            {[
              ['Reasoning steps',  steps.filter(s => s.stage === 'thought').length],
              ['Tool calls',       toolCallCount],
              ['NemoClaw blocks',  steps.filter(s => s.stage === 'nemoclaw').length],
            ].map(([label, value]) => (
              <div key={label}>
                <div style={{ fontSize: 9, color: '#2a5a2a', letterSpacing: '0.1em', fontFamily: 'monospace' }}>{label.toUpperCase()}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#4ade80', fontFamily: 'monospace' }}>{value}</div>
              </div>
            ))}
          </div>
          {crisisMode && (
            <div style={{ marginTop: 10, fontSize: 11, color: '#555', fontFamily: 'monospace', borderTop: '1px solid #1e1e1e', paddingTop: 10 }}>
              Crisis scenario ran: suspicious charge · 6 subscriptions · food overspend · paycheck detected
            </div>
          )}
        </div>
      )}
    </div>
  );
}
