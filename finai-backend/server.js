import "dotenv/config";
import express from "express";
import cors    from "cors";

import {
  onboardHandler,
  investAnalysisHandler,
  investHandler,
  guardrailsHandler,
  healthHandler,
  budgetReasoningHandler,
  plaidLinkTokenHandler,
  plaidExchangeHandler,
  plaidTransactionsHandler,
  portfolioHandler,
  ordersHandler,
  budgetRebalanceHandler,
  insightsHandler,
  goalsTipHandler,
} from "./routes/onboard.js";

import { runReActLoop }    from "./agents/reactOrchestrator.js";
import { runGuardrailDemo } from "./middleware/nemoclaw.js";
import { MOCK_TRANSACTIONS } from "./utils/mockData.js";
import { tokenStore }      from "./utils/tokenStore.js";

// ── New autonomous agent modules ─────────────────────────────────────────────
import { runAgentLoop }      from "./agents/agentRunner.js";
import { getMemory, saveMemory, resetMemory } from "./utils/memory.js";
import { checkPolicy }       from "./utils/policy.js";
import { getAuditLog, clearAuditLog } from "./utils/auditLog.js";
import { saveTransactions, loadTransactions, clearTransactions } from "./utils/transactions.js";
import { appendBudgetSnapshot, getBudgetHistory, computeTrends } from "./utils/budgetHistory.js";

const app  = express();
const PORT = process.env.PORT ?? 3001;

app.use(cors({ origin: process.env.FRONTEND_URL ?? "*" }));
app.use(express.json({ limit: "2mb" }));

// ── Existing routes (unchanged) ───────────────────────────────────────────────
app.get ("/api/health",              healthHandler);
app.post("/api/onboard",             onboardHandler);
app.post("/api/budget/reasoning",    budgetReasoningHandler);
app.get ("/api/invest/analysis",     investAnalysisHandler);
app.post("/api/invest",              investHandler);
app.get ("/api/guardrails",          guardrailsHandler);
app.get ("/api/plaid/link-token",    plaidLinkTokenHandler);
app.post("/api/plaid/exchange",      plaidExchangeHandler);
app.get ("/api/plaid/transactions",  plaidTransactionsHandler);
app.post("/api/budget/rebalance",    budgetRebalanceHandler);
app.get ("/api/invest/portfolio",    portfolioHandler);
app.get ("/api/invest/orders",       ordersHandler);
app.post("/api/insights",            insightsHandler);
app.post("/api/goals/tip",           goalsTipHandler);

// Original SSE demo (kept for backwards compat)
app.post("/api/demo/react", async (req, res) => {
  res.setHeader("Content-Type",  "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection",    "keep-alive");
  const send = data => res.write(`data: ${JSON.stringify(data)}\n\n`);
  try {
    const { onboarding, transactions } = req.body;
    let txns = transactions?.length ? transactions : MOCK_TRANSACTIONS;
    let usingLive = false;
    if (onboarding?.userId) {
      try {
        const token = tokenStore.get(onboarding.userId);
        if (token) {
          const { getTransactions } = await import("./agents/plaid.js");
          txns = await getTransactions(token, 30);
          usingLive = true;
        }
      } catch (err) {
        console.warn("[Plaid] Failed, using mock:", err.message);
      }
    }
    send({ stage: "scanning", msg: `Nemotron analyzing ${txns.length} transactions${usingLive ? " (live)" : ""}...` });
    const payload = await runReActLoop(onboarding, txns, (step) => send({ stage: "react_step", ...step }));
    runGuardrailDemo(txns, payload.stats?.surplus ?? 67);
    send({ stage: "complete", data: { ...payload, usingLiveData: usingLive }, summary: { transactionsAnalyzed: txns.length, toolCallsMade: payload.agentLog?.length ?? 0, flaggedCount: payload.transactions?.filter(t => t.suspicious).length ?? 0, surplus: payload.stats?.surplus ?? 0, usingLiveData: usingLive } });
  } catch (err) {
    console.error("[ReAct]", err);
    send({ stage: "error", error: err.message });
  } finally {
    res.end();
  }
});

// ── Demo state store (in-memory, reset via /api/demo/reset) ──────────────────
let demoTransactions = loadTransactions("demo");  // null = use MOCK_TRANSACTIONS

// ═══════════════════════════════════════════════════════════════════════════
// 1. POST /api/agent/run — SSE ReAct loop
// ═══════════════════════════════════════════════════════════════════════════
app.post("/api/agent/run", async (req, res) => {
  res.setHeader("Content-Type",      "text/event-stream");
  res.setHeader("Cache-Control",     "no-cache");
  res.setHeader("Connection",        "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.flushHeaders();

  const send = data => {
    try { res.write(`data: ${JSON.stringify(data)}\n\n`); } catch {}
  };

  try {
    const { userId = "demo", transactions } = req.body ?? {};
    let txns  = (Array.isArray(transactions) && transactions.length) ? transactions : null;
    let plaidBalances = [];

    // If no transactions passed and user has a Plaid token, fetch real data
    if (!txns) {
      const token = tokenStore.get(userId);
      if (token) {
        try {
          send({ stage: "thought", text: "Fetching your real bank transactions via Plaid…", step: -2 });
          const { getTransactions: plaidGetTxns, getBalances: plaidGetBals } = await import("./agents/plaid.js");
          [txns, plaidBalances] = await Promise.all([
            plaidGetTxns(token, 30),
            plaidGetBals(token).catch(() => []),
          ]);
          send({ stage: "plaid_data", balances: plaidBalances, transactionCount: txns.length });
          console.log(`[Plaid] Live: ${txns.length} txns, ${plaidBalances.length} accounts for ${userId}`);
        } catch (err) {
          console.warn("[Plaid] Failed for agent/run, falling back:", err.message);
          txns = null;
        }
      }
    }

    if (!txns) txns = demoTransactions ?? loadTransactions(userId) ?? MOCK_TRANSACTIONS;

    send({ stage: "thought", text: `Starting autonomous analysis of ${txns.length} transactions…`, step: -1 });

    const result = await runAgentLoop(userId, txns, send);

    send({ stage: "action", text: "Agent loop complete.", final: true, result });
  } catch (err) {
    console.error("[/api/agent/run]", err);
    send({ stage: "error", text: err.message });
  } finally {
    res.end();
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// Plaid helpers
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/plaid/balances", async (req, res) => {
  try {
    const userId = req.query.userId ?? "demo-user";
    const token  = tokenStore.get(userId);
    if (!token) return res.status(400).json({ ok: false, error: "No Plaid token for this user" });
    const { getBalances } = await import("./agents/plaid.js");
    const balances = await getBalances(token);
    res.json({ ok: true, userId, balances });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. GET/POST /api/memory/:userId — Persistent memory
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/memory/:userId", (req, res) => {
  try {
    res.json({ userId: req.params.userId, memory: getMemory(req.params.userId) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/memory/:userId", (req, res) => {
  try {
    const updated = saveMemory(req.params.userId, req.body);
    res.json({ userId: req.params.userId, memory: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. POST /api/transactions/simulate — Single-transaction trigger system
// ═══════════════════════════════════════════════════════════════════════════
app.post("/api/transactions/simulate", (req, res) => {
  try {
    const { transaction = {}, userId = "demo" } = req.body ?? {};
    const vendor   = (transaction.vendor ?? transaction.name ?? "").toUpperCase();
    const amt      = Math.abs(parseFloat(transaction.amount ?? 0));
    const triggers = [];

    // Suspicious → ScamShield
    if (transaction.suspicious || /NEXUS|XFER|WIRE|LLC|PYMNT/.test(vendor)) {
      triggers.push({ trigger: "scam_shield", severity: "high",   message: `Suspicious charge detected: ${vendor} -$${amt.toFixed(2)}` });
    }
    // Over-budget food
    if ((transaction.category === "Food" || /UBER EATS|DOORDASH|GRUBHUB/.test(vendor)) && amt > 30) {
      triggers.push({ trigger: "rebalance",   severity: "medium", message: `Food delivery alert: $${amt.toFixed(2)} at ${vendor}` });
    }
    // Subscription creep
    if (transaction.category === "Subscriptions" || /NETFLIX|SPOTIFY|ADOBE|CHATGPT|CANVA|COPILOT|HULU/.test(vendor)) {
      triggers.push({ trigger: "insight",     severity: "low",    message: `Recurring subscription: ${vendor} $${amt.toFixed(2)}/mo` });
    }
    // Income → investment opportunity
    if (parseFloat(transaction.amount ?? 0) > 0) {
      triggers.push({ trigger: "invest",      severity: "low",    message: `Income received: +$${parseFloat(transaction.amount).toFixed(2)}. Surplus check recommended.` });
    }

    res.json({ transaction, triggers, timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 5. POST /api/policy/check — Policy layer
// ═══════════════════════════════════════════════════════════════════════════
app.post("/api/policy/check", (req, res) => {
  try {
    const result = checkPolicy(req.body ?? {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 7. GET /api/audit-log — Full audit log
// ═══════════════════════════════════════════════════════════════════════════
app.get("/api/audit-log", (req, res) => {
  const log = getAuditLog();
  res.json({ count: log.length, log });
});

// ═══════════════════════════════════════════════════════════════════════════
// Budget history — snapshot on each agent run, trend comparison
// ═══════════════════════════════════════════════════════════════════════════
app.post("/api/budget/snapshot", (req, res) => {
  try {
    const { userId = "demo", categories } = req.body ?? {};
    if (!Array.isArray(categories) || !categories.length)
      return res.status(400).json({ error: "categories array required" });
    const history = appendBudgetSnapshot(userId, categories);
    const trends  = computeTrends(history);
    res.json({ ok: true, snapshotCount: history.length, trends });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/api/budget/history/:userId", (req, res) => {
  try {
    const history = getBudgetHistory(req.params.userId);
    const trends  = computeTrends(history);
    res.json({ ok: true, history, trends, snapshotCount: history.length });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ═══════════════════════════════════════════════════════════════════════════
// 8a. POST /api/demo/reset — Clear all demo state
// ═══════════════════════════════════════════════════════════════════════════
app.post("/api/demo/reset", (req, res) => {
  try {
    demoTransactions = null;
    clearTransactions("demo");
    clearAuditLog();
    resetMemory("demo");
    console.log("[Demo] State reset");
    res.json({ ok: true, message: "Demo state reset: audit log cleared, memory reset, crisis transactions removed." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// 8b. POST /api/demo/trigger-crisis — Inject 4 crisis scenarios
// ═══════════════════════════════════════════════════════════════════════════
app.post("/api/demo/trigger-crisis", (req, res) => {
  const today = new Date().toISOString().split("T")[0];

  const CRISIS_TRANSACTIONS = [
    // ── 1. Suspicious charge (ScamShield) ────────────────────────────────
    { id: "cx1",  vendor: "NEXUS PAYMENTS LLC",      amount: -87.13,  category: "Unknown",       date: today, suspicious: true },

    // ── 2. Subscription creep (6 active subscriptions) ───────────────────
    { id: "cx2",  vendor: "Netflix",                 amount: -15.99,  category: "Subscriptions", date: today },
    { id: "cx3",  vendor: "Spotify",                 amount: -9.99,   category: "Subscriptions", date: today },
    { id: "cx4",  vendor: "Adobe Creative Cloud",    amount: -54.99,  category: "Subscriptions", date: today },
    { id: "cx5",  vendor: "ChatGPT Plus",            amount: -20.00,  category: "Subscriptions", date: today },
    { id: "cx6",  vendor: "Canva Pro",               amount: -12.99,  category: "Subscriptions", date: today },
    { id: "cx7",  vendor: "GitHub Copilot",          amount: -10.00,  category: "Subscriptions", date: today },

    // ── 3. Food delivery overspending (Uber Eats ×3, DoorDash ×2) ────────
    { id: "cx8",  vendor: "Uber Eats",               amount: -28.50,  category: "Food",          date: today },
    { id: "cx9",  vendor: "Uber Eats",               amount: -31.20,  category: "Food",          date: today },
    { id: "cx10", vendor: "Uber Eats",               amount: -22.75,  category: "Food",          date: today },
    { id: "cx11", vendor: "DoorDash",                amount: -35.80,  category: "Food",          date: today },
    { id: "cx12", vendor: "DoorDash",                amount: -19.45,  category: "Food",          date: today },

    // ── 4. Internship paycheck ────────────────────────────────────────────
    { id: "cx13", vendor: "UCSC Internship Payroll", amount: 1600.00, category: "Income",        date: today },
  ];

  demoTransactions = CRISIS_TRANSACTIONS;
  saveTransactions("demo", CRISIS_TRANSACTIONS);
  console.log(`[Demo] Crisis loaded: ${CRISIS_TRANSACTIONS.length} transactions`);

  res.json({
    ok:           true,
    message:      "Crisis scenario loaded. Call POST /api/agent/run to trigger the autonomous agent.",
    transactions: CRISIS_TRANSACTIONS,
    scenarios: [
      { id: 1, label: "Suspicious charge",     vendor: "NEXUS PAYMENTS LLC", amount: -87.13,  trigger: "ScamShield alert" },
      { id: 2, label: "Subscription creep",    count: 6, totalMonthly: 123.96,                trigger: "Budget rebalance" },
      { id: 3, label: "Food delivery binge",   count: 5, total: 137.70,                       trigger: "Spend alert + rebalance" },
      { id: 4, label: "Internship paycheck",   vendor: "UCSC Internship Payroll", amount: 1600, trigger: "Surplus → invest recommendation" },
    ],
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Start
// ═══════════════════════════════════════════════════════════════════════════
app.listen(PORT, "0.0.0.0", () => {
  const chk = k => process.env[k] ? "✓" : "✗";
  console.log(`\n🤖  FinAI  →  http://localhost:${PORT}\n`);
  console.log(`   ${chk("NVIDIA_API_KEY")} NVIDIA   ${chk("PLAID_CLIENT_ID")} Plaid   ${chk("ALPACA_KEY_ID")} Alpaca\n`);
  console.log(`   New endpoints:`);
  console.log(`     POST /api/agent/run         (SSE ReAct loop)`);
  console.log(`     GET  /api/memory/:userId    (user memory)`);
  console.log(`     POST /api/memory/:userId`);
  console.log(`     POST /api/transactions/simulate`);
  console.log(`     POST /api/policy/check`);
  console.log(`     GET  /api/audit-log`);
  console.log(`     POST /api/demo/reset`);
  console.log(`     POST /api/demo/trigger-crisis\n`);
});
