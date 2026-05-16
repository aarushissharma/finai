import { useState, useCallback } from 'react';
import { usePlaidLink } from 'react-plaid-link';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export default function PlaidConnect({ userId = 'demo-user', onConnected }) {
  const [linkToken, setLinkToken] = useState(null);
  const [loading,   setLoading]   = useState(false);
  const [connected, setConnected] = useState(false);
  const [error,     setError]     = useState(null);

  async function getLinkToken() {
    setLoading(true);
    setError(null);
    try {
      const res  = await fetch(`${API}/api/plaid/link-token?userId=${userId}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setLinkToken(data.linkToken);
    } catch (err) {
      setError('Failed to connect. Try again.');
    }
    setLoading(false);
  }

  const onSuccess = useCallback(async (publicToken) => {
    try {
      const res = await fetch(`${API}/api/plaid/exchange`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ publicToken, userId }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error);
      setConnected(true);
      onConnected?.(userId);
    } catch {
      setError('Bank connection failed. Try again.');
    }
  }, [userId, onConnected]);

  const { open, ready } = usePlaidLink({
    token:     linkToken ?? '',
    onSuccess,
  });

  if (connected) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', background: '#0d1a0d', border: '1px solid #1e3a1e', borderRadius: 8, fontFamily: 'monospace' }}>
      <span style={{ color: '#4ade80' }}>●</span>
      <span style={{ fontSize: 13, color: '#4ade80' }}>Bank connected — using live transactions</span>
    </div>
  );

  return (
    <div>
      {!linkToken ? (
        <button onClick={getLinkToken} disabled={loading} style={{
          padding: '12px 24px', background: '#4ade80', color: '#000',
          border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700,
          cursor: loading ? 'wait' : 'pointer', fontFamily: 'monospace',
          opacity: loading ? 0.7 : 1,
        }}>
          {loading ? '⟳ Connecting...' : '🏦 Connect Your Bank'}
        </button>
      ) : (
        <button onClick={() => open()} disabled={!ready} style={{
          padding: '12px 24px', background: '#4ade80', color: '#000',
          border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700,
          cursor: ready ? 'pointer' : 'wait', fontFamily: 'monospace',
        }}>
          Open Bank Login →
        </button>
      )}
      {error && <div style={{ color: '#ef4444', fontSize: 12, marginTop: 8, fontFamily: 'monospace' }}>{error}</div>}
      <div style={{ fontSize: 11, color: '#333', marginTop: 8, fontFamily: 'monospace' }}>
        Sandbox: use "user_good" / "pass_good"
      </div>
    </div>
  );
}