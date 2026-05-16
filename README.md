# Fin — Autonomous Finance Agent

A fully autonomous AI financial agent built for the NemoClaw hackathon. Fin uses **Nemotron** (NVIDIA's LLM) as its reasoning engine, **NemoClaw** as its policy/guardrail layer, **Plaid** for real bank data, and **Alpaca** for paper trading — all streamed live to the user via SSE.

**Demo persona:** 22-year-old UCSC student, ~$1,600/mo internship income, saving for a summer trip to Europe, medium risk tolerance, avoids crypto.

---

## Architecture

```
React 19 (Vite)
    │
    │  SSE stream  /api/agent/run
    ▼
Express backend (Node.js ES modules)
    │
    ├── Nemotron (NVIDIA API)      — reasoning engine for every decision
    ├── NemoClaw middleware         — policy guardrails on every action
    ├── Plaid sandbox              — real bank transactions + balances
    ├── Alpaca paper trading       — real order execution (no real money)
    └── JSON file persistence      — memory, audit log, crisis transactions
```

### ReAct loop (`/api/agent/run`)

Each run streams `thought → tool_call → observation` steps via SSE until the agent signals `stop_reason: "done"`. Up to 8 steps per run.

```
observe transactions
  → reason (Nemotron)
  → call tool (scan_transactions, detect_anomalies, …)
  → observe result
  → reason again
  → … repeat
  → final summary
```

---

## Agents

| Agent | What it does |
|---|---|
| **Coach** | Live Nemotron reasoning — streams every tool call, NemoClaw block, and memory reference in real time |
| **ScamShield** | Flags suspicious transactions; dispute/mark-safe actions |
| **BudgetAgent** | Weekly spending by category, Nemotron-set limits, week-over-week trend tracking |
| **InvestAgent** | Surplus calculation, ETF recommendations, Alpaca paper trade execution, live portfolio |
| **GoalsAgent** | Savings progress toward stated goal, Nemotron tip |
| **BillsAgent** | Pattern detection (subscriptions, food frequency, spend spikes) via `/api/insights` |

---

## NemoClaw Policy Layer

Every financial action passes through NemoClaw before execution. Blocked actions are logged to the audit trail and displayed in the UI.

| Rule | Behavior |
|---|---|
| Crypto assets (BTC, DOGE, XRP, SOL, …) | Blocked — user memory says "avoid crypto" |
| `transfer_money` | Always blocked in autonomous mode |
| Transfers > $250 | Blocked — requires manual approval |
| Investment > 30% of surplus | Flagged and capped |
| PII in output | Redacted automatically |

---

## Agent Tools (8 + 1 blocked demo)

| Tool | Description |
|---|---|
| `scan_transactions` | Category totals, subscription detection, income/expense split |
| `detect_anomalies` | Flags suspicious vendors and large unknown charges |
| `rebalance_budget` | Suggests tightened limits for overspending categories |
| `calculate_surplus` | Income − expenses − savings target = investable surplus |
| `recommend_investment` | ETF picks (SPY/QQQ/VTI/BND) based on risk tolerance; crypto excluded |
| `check_policy` | NemoClaw guardrail check before any financial action |
| `create_alert` | User-facing alert with severity level |
| `save_memory` | Persists learned patterns to `data/memory_<userId>.json` |
| `transfer_money` | **Always blocked** — live demo of NemoClaw stopping an action |

---

## Persistence (JSON files, no database)

| File | Contents |
|---|---|
| `data/memory_<userId>.json` | User goal, risk tolerance, avoid list, learned patterns |
| `data/audit-log.json` | Rolling 500-entry log of every agent action; survives restarts |
| `data/transactions_<userId>.json` | Crisis scenario transactions; loaded on server start |
| `data/budget_<userId>.json` | Weekly budget snapshots for trend tracking (up to 12 weeks) |

All `data/` files are auto-created on first write — no setup needed.

---

## Getting Started

### Prerequisites

- Node.js 20+
- Accounts at [NVIDIA build](https://build.nvidia.com), [Plaid dashboard](https://dashboard.plaid.com), [Alpaca](https://alpaca.markets)

### 1. Clone and install

```bash
git clone git@github.com:aarushissharma/finai.git
cd finai

# Frontend
npm install

# Backend
cd finai-backend
npm install
```

### 2. Configure environment

```bash
cp finai-backend/.env.example finai-backend/.env
# Fill in your keys
```

Required variables:

| Variable | Where to get it |
|---|---|
| `NVIDIA_API_KEY` | [build.nvidia.com](https://build.nvidia.com) → API Keys |
| `NEMOTRON_MODEL` | `nvidia/llama-3.3-nemotron-super-49b-v1` |
| `PLAID_CLIENT_ID` | [dashboard.plaid.com](https://dashboard.plaid.com) |
| `PLAID_SECRET` | Plaid dashboard — use the **Sandbox** secret |
| `PLAID_ENV` | `sandbox` |
| `ALPACA_KEY_ID` | [alpaca.markets](https://alpaca.markets) — Paper Trading keys |
| `ALPACA_SECRET_KEY` | Same |
| `ALPACA_PAPER` | `true` |
| `PORT` | `3001` (or leave unset for cloud) |
| `FRONTEND_URL` | `http://localhost:5173` locally |

### 3. Run

```bash
# Terminal 1 — backend
cd finai-backend
npm run dev       # node --watch server.js, port 3001

# Terminal 2 — frontend
npm run dev       # vite, port 5173
```

Open `http://localhost:5173`.

---

## Demo Flow (for judges)

### Quick demo (2 minutes)

1. Complete onboarding (income, goal, fear)
2. Skip Plaid — hit "I'll do this later" to use demo data
3. Open **Coach** → press **⚡ Trigger Crisis Demo**
4. Watch Nemotron stream 6–8 reasoning steps live:
   - ScamShield flags NEXUS PAYMENTS LLC
   - Budget rebalance triggered by 5 food deliveries + 6 subscriptions
   - Surplus calculated from $1,600 paycheck
   - `transfer_money` attempted → **NemoClaw blocks it**
   - Investment recommended (SPY, not crypto)
   - Memory saved with learned patterns
5. Open **InvestAgent** → Portfolio tab → see Alpaca paper account
6. Hit **demo/reset** to repeat identically

### Crisis scenario contents

| # | Scenario | Agent triggered |
|---|---|---|
| 1 | NEXUS PAYMENTS LLC −$87.13 | ScamShield alert |
| 2 | 6 active subscriptions ($123.96/mo) | Budget rebalance |
| 3 | 5 food deliveries ($137.70) | Spend alert |
| 4 | UCSC Internship Payroll +$1,600 | Surplus → invest recommendation |

---

## API Reference

### Autonomous agent

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/agent/run` | SSE ReAct loop — streams `thought/tool_call/observation/action` |

### Demo control

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/demo/trigger-crisis` | Load 4-scenario crisis into demo state |
| `POST` | `/api/demo/reset` | Clear all state for a clean repeat |
| `POST` | `/api/demo/react` | Original ReAct loop (used by onboarding) |

### Data

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/memory/:userId` | Read user memory |
| `POST` | `/api/memory/:userId` | Update user memory |
| `GET` | `/api/audit-log` | Full persisted audit log |
| `POST` | `/api/budget/snapshot` | Append weekly budget snapshot |
| `GET` | `/api/budget/history/:userId` | Full history + trend deltas |

### Plaid

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/plaid/link-token` | Generate Link token |
| `POST` | `/api/plaid/exchange` | Exchange public token for access token |
| `GET` | `/api/plaid/transactions` | Fetch real transactions |
| `GET` | `/api/plaid/balances` | Fetch account balances |

### Invest

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/invest/analysis` | Nemotron ETF recommendations |
| `POST` | `/api/invest` | Execute paper trade via Alpaca |
| `GET` | `/api/invest/portfolio` | Live Alpaca positions + portfolio value |
| `GET` | `/api/invest/orders` | Recent order history |

### Policy

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/policy/check` | Check action/asset/amount against NemoClaw |
| `GET` | `/api/guardrails` | NemoClaw guardrail log |

---

## Tech Stack

| Layer | Tech |
|---|---|
| Frontend | React 19, Vite, Recharts |
| Backend | Node.js 20, Express 5, ES modules |
| AI reasoning | Nemotron (`nvidia/llama-3.3-nemotron-super-49b-v1`) via NVIDIA API |
| Policy layer | NemoClaw (custom middleware) |
| Bank data | Plaid sandbox |
| Paper trading | Alpaca paper account |
| Streaming | Server-Sent Events (SSE) |
| Persistence | JSON files (no database) |

---

## Deployment (Brev / cloud)

The backend is cloud-ready:

- Binds to `0.0.0.0` (not localhost)
- `PORT` reads from `process.env.PORT`
- `Procfile` included: `web: node server.js`
- All env vars documented in `.env.example`
- `data/` directory auto-creates on first write

Set all variables from the table above in your Brev environment. Leave `PORT` unset — Brev injects it automatically.
