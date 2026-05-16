import { useState, useEffect, useRef } from 'react';
import styles from './Onboarding.module.css';
import PlaidConnect from '../../components/PlaidConnect/PlaidConnect';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

const STEPS = [
  { key: 'income', eyebrow: "Let's get started", question: "What's your monthly income?", sub: 'Include everything — allowance, part-time work, transfers from home.', type: 'number', placeholder: '1200', prefix: '$' },
  { key: 'goal',   eyebrow: 'Good.',             question: "What's your #1 money goal right now?", sub: 'Be specific. The more real it is, the better Fin can help.', type: 'text', placeholder: 'Save $500 by June for a trip' },
  { key: 'fear',   eyebrow: 'Almost there.',     question: "What's your biggest money fear?", sub: "No judgment. This is how Fin knows where to watch your back.", type: 'choice', choices: ['Running out before the month ends', 'Forgetting a bill and getting hit with a fee', 'Never actually saving anything real', 'Getting scammed or quietly overcharged'] },
];

function parseSavingsTarget(goalText) {
  const match = goalText?.match(/\$?(\d+)/);
  return match ? parseInt(match[1]) : 300;
}

export default function Onboarding({ onComplete }) {
  const [step,          setStep]          = useState(0);
  const [answers,       setAnswers]       = useState({});
  const [inputVal,      setInputVal]      = useState('');
  const [exiting,       setExiting]       = useState(false);
  const [finishing,     setFinishing]     = useState(false);
  const [running,       setRunning]       = useState(false);
  const [status,        setStatus]        = useState('');
  const [userId,        setUserId]        = useState('demo-user');
  const [finalAnswers,  setFinalAnswers]  = useState(null);
  const inputRef = useRef(null);
  const current  = STEPS[step];

  useEffect(() => {
    if (current?.type !== 'choice' && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 420);
    }
  }, [step]);

  const advance = (val) => {
    const value = val ?? inputVal;
    if (!value && current.type !== 'choice') return;
    const next = { ...answers, [current.key]: value };
    setAnswers(next);
    setExiting(true);
    setTimeout(() => {
      setExiting(false);
      setInputVal('');
      if (step < STEPS.length - 1) {
        setStep(s => s + 1);
      } else {
        // Save answers, show bank connect screen — DON'T call backend yet
        setFinalAnswers(next);
        setFinishing(true);
      }
    }, 350);
  };

  async function handleReady(uid) {
    const activeUserId = uid ?? userId;
    setRunning(true);
    setStatus('Connecting to Nemotron agents');
    try {
      const res = await fetch(`${API}/api/demo/react`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          onboarding: {
            name:          'Friend',
            monthlyIncome: Number(finalAnswers?.income) || 1200,
            primaryGoal:   finalAnswers?.goal?.toLowerCase().includes('invest') ? 'invest' : 'save',
            savingsTarget: parseSavingsTarget(finalAnswers?.goal),
            userId:        activeUserId,
          },
          transactions: [],
        }),
      });
      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let   payload = null;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = decoder.decode(value).split('\n').filter(l => l.startsWith('data: '));
        for (const line of lines) {
          try {
            const event = JSON.parse(line.slice(6));
            if (event.stage === 'react_step' && event.toolName) {
              const labels = {
                analyze_transactions:         'Scanning for fraud and patterns...',
                set_budget_limits:            'Setting smart budgets...',
                check_investment_opportunity: 'Checking for surplus...',
                get_spending_velocity:        'Analyzing spending pace...',
                fire_alert:                   'Generating alerts...',
              };
              setStatus(labels[event.toolName] ?? 'Agent running...');
            }
            if (event.stage === 'complete') payload = event.data;
          } catch {}
        }
      }
      onComplete(finalAnswers, payload);
    } catch (err) {
      console.error('Backend error:', err);
      onComplete(finalAnswers, null);
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.progressTrack}>
        <div className={styles.progressFill} style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>
      <div className={styles.logo}>fin<span className={styles.logoDot}>.</span></div>

      {finishing ? (
        <div className={styles.finishing}>
          <div className={styles.finishingIcon}>✦</div>

          {running ? (
            // Running — show progress
            <>
              <h2 className={styles.finishingTitle}>{status}<span className={styles.logoDot}>.</span></h2>
              <p className={styles.finishingSub}>Nemotron is analyzing your finances and taking action...</p>
            </>
          ) : (
            // Bank connect screen — shown BEFORE backend runs
            <>
              <h2 className={styles.finishingTitle}>One more thing<span className={styles.logoDot}>.</span></h2>
              <p className={styles.finishingSub}>Connect your bank so Nemotron can analyze your real transactions.</p>
              <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', width: '100%', maxWidth: 340 }}>
                <PlaidConnect
                  userId={userId}
                  onConnected={(uid) => {
                    setUserId(uid);
                    handleReady(uid);
                  }}
                />
                <button
                  onClick={() => handleReady(userId)}
                  style={{
                    width: '100%', padding: '14px 24px',
                    background: 'transparent',
                    color: '#666',
                    border: '1px solid #2a2a2a',
                    borderRadius: 10,
                    fontSize: 14,
                    cursor: 'pointer',
                    fontFamily: 'monospace',
                    letterSpacing: '0.03em',
                  }}
                >
                  Skip → use demo data
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={`${styles.content} ${exiting ? styles.exit : styles.enter}`}>
          <p className={styles.eyebrow}>{current.eyebrow}</p>
          <h1 className={styles.question}>{current.question}</h1>
          <p className={styles.sub}>{current.sub}</p>
          {current.type === 'choice' ? (
            <div className={styles.choices}>
              {current.choices.map(choice => (
                <button key={choice} className={styles.choiceBtn} onClick={() => advance(choice)}>
                  <span className={styles.choiceDot} />{choice}
                </button>
              ))}
            </div>
          ) : (
            <div className={styles.inputWrap}>
              {current.prefix && <span className={styles.prefix}>{current.prefix}</span>}
              <input
                ref={inputRef}
                className={styles.input}
                type={current.type}
                placeholder={current.placeholder}
                value={inputVal}
                onChange={e => setInputVal(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && advance()}
              />
              <button className={styles.continueBtn} onClick={() => advance()}>
                Continue<span className={styles.arrow}>→</span>
              </button>
            </div>
          )}
          <div className={styles.stepCounter}>{step + 1} / {STEPS.length}</div>
        </div>
      )}
    </div>
  );
}
