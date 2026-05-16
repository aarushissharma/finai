import { runReActLoop } from "../agents/reactOrchestrator.js";
import { getGuardrailLog } from "../middleware/nemoclaw.js";
import { MOCK_TRANSACTIONS } from "../utils/mockData.js";
import { tokenStore } from "../utils/tokenStore.js";

export async function onboardHandler(req, res) {
  try {
    const { name, monthlyIncome, primaryGoal, savingsTarget, transactions } = req.body;
    if (!monthlyIncome || !primaryGoal || !savingsTarget) return res.status(400).json({ error: "Required: monthlyIncome, primaryGoal, savingsTarget" });
    const onboarding = { name: name ?? "Friend", monthlyIncome: Number(monthlyIncome), primaryGoal, savingsTarget: Number(savingsTarget) };
    const txns = transactions?.length ? transactions : MOCK_TRANSACTIONS;
    const payload = await runReActLoop(onboarding, txns, null);
    return res.json({ ok: true, data: payload });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function investAnalysisHandler(req, res) {
  try {
    const { surplus = 67, goal = "save" } = req.query;
    const s = Number(surplus);
    const isConservative = !goal.toLowerCase().includes('invest') && !goal.toLowerCase().includes('growth');
    const options = [
      { symbol: "SPY",    name: "S&P 500 ETF",     type: "ETF",    riskLevel: 2, color: "#4ade80", emoji: "📈", analysis: { pros: ["500 companies, instant diversification", "Historically ~10%/year returns"], cons: ["Slow vs individual stocks", "Drops in market crashes"], fit: "Best for savings-first goals.", recommendScore: isConservative ? 9 : 7, teachMoment: "Owning SPY is like owning a tiny slice of 500 companies at once." }},
      { symbol: "VTI",    name: "Total Market ETF", type: "ETF",    riskLevel: 2, color: "#34d399", emoji: "🌍", analysis: { pros: ["Entire US market in one fund", "Extremely low fees (0.03%)"], cons: ["Similar to SPY but broader", "Still drops in recessions"], fit: "Great low-cost alternative to SPY.", recommendScore: isConservative ? 8 : 6, teachMoment: "VTI owns over 4000 US companies — maximum diversification." }},
      { symbol: "QQQ",    name: "Nasdaq-100 ETF",   type: "ETF",    riskLevel: 3, color: "#60a5fa", emoji: "💻", analysis: { pros: ["Top tech companies (Apple, Google, Nvidia)", "Strong growth track record"], cons: ["More volatile than SPY", "Tech-heavy concentration risk"], fit: "Good if you want more growth potential.", recommendScore: isConservative ? 6 : 9, teachMoment: "QQQ bets that tech companies will keep dominating the economy." }},
      { symbol: "SCHD",   name: "Dividend ETF",     type: "ETF",    riskLevel: 2, color: "#a78bfa", emoji: "💰", analysis: { pros: ["Pays dividends every quarter", "Less volatile than growth ETFs"], cons: ["Lower growth than SPY long-term", "Less exciting for young investors"], fit: "Best for passive income focus.", recommendScore: isConservative ? 7 : 5, teachMoment: "Dividends are like rent income — companies pay you just for owning their stock." }},
      { symbol: "BTCUSD", name: "Bitcoin",          type: "Crypto", riskLevel: 5, color: "#f59e0b", emoji: "₿",  analysis: { pros: ["Highest potential upside", "Trades 24/7, no market hours"], cons: ["Can drop 50%+ in weeks", "No earnings backing it"], fit: "Only invest what you can afford to lose.", recommendScore: 3, teachMoment: "Bitcoin's value comes from scarcity — only 21 million will ever exist." }},
      { symbol: "ETHUSD", name: "Ethereum",         type: "Crypto", riskLevel: 5, color: "#818cf8", emoji: "⟠",  analysis: { pros: ["Powers DeFi and smart contracts", "Strong developer community"], cons: ["Extremely volatile", "Regulatory uncertainty"], fit: "Speculative — not for savings goals.", recommendScore: 2, teachMoment: "Ethereum is programmable money — developers build financial apps on top of it." }},
      { symbol: "AAPL",   name: "Apple Inc.",       type: "Stock",  riskLevel: 2, color: "#f472b6", emoji: "🍎", analysis: { pros: ["World's most profitable company", "Pays dividends, massive buybacks"], cons: ["Single stock = single point of failure", "Already expensive valuation"], fit: "Solid but less diversified than ETFs.", recommendScore: 5, teachMoment: "Buying one stock means your money rises and falls with one company's fate." }},
      { symbol: "NVDA",   name: "NVIDIA",           type: "Stock",  riskLevel: 4, color: "#4ade80", emoji: "🖥",  analysis: { pros: ["Dominant AI chip maker — powers Nemotron", "Revenue growing 100%+ year-over-year"], cons: ["Extremely high valuation", "Semiconductor cycles are brutal"], fit: "High risk, high reward — not for conservatives.", recommendScore: isConservative ? 3 : 6, teachMoment: "NVIDIA makes the GPUs powering most AI including the Nemotron model running this app." }},
    ];
    const enriched = options.map(opt => ({ ...opt, projectedGrowth: buildCurve(s, opt.riskLevel) }));
    const recommended = isConservative ? "SPY" : "QQQ";
    const overallAdvice = isConservative
      ? `With a savings-first goal, SPY gives broad market exposure and ~10% historical annual returns. Start with $${Math.min(s, 50)} and invest consistently.`
      : `For growth, QQQ captures tech sector momentum. With $${s} available, consider splitting between QQQ and SPY.`;
    return res.json({ ok: true, data: { options: enriched, recommended, overallAdvice, surplus: s } });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function investHandler(req, res) {
  try {
    const { surplus, goal, symbol = "SPY", customAmount } = req.body;
    const amount = customAmount ? Number(customAmount) : Number(surplus);
    if (!amount || amount < 1) return res.status(400).json({ error: "amount must be >= $1" });
    const { checkInvestmentPolicy } = await import("../middleware/nemoclaw.js");
    const policy = checkInvestmentPolicy(amount, amount);
    if (!policy.allowed) return res.json({ ok: false, reason: policy.reason });
    try {
      const { executeTrade } = await import("../agents/alpaca.js");
      const trade = await executeTrade(policy.cappedAt, symbol);
      console.log(`[Alpaca] Order placed: ${trade.orderId} ${trade.symbol} $${policy.cappedAt}`);
      return res.json({ ok: true, data: { trade: { ...trade, guardrailNote: policy.warned ? policy.reason : null } } });
    } catch (err) {
      console.error("[Alpaca] Error:", err.message);
      return res.json({ ok: true, data: { trade: { ok: true, orderId: `sim-${Date.now()}`, symbol, amount: policy.cappedAt, status: "filled", paper: true, simulated: true, filledAt: new Date().toISOString() } } });
    }
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function budgetReasoningHandler(req, res) {
  try {
    const { categories, monthlyIncome, savingsTarget, goal } = req.body;
    const { nemotronJSON } = await import("../utils/openclaw.js");
    const result = await nemotronJSON(`You are a financial coach for college students. In 2 sentences explain why these WEEKLY budget limits make sense based on their actual spending. Be specific. Sound like a smart friend. Return JSON: { "reasoning": "str" }`, JSON.stringify({ categories, monthlyIncome, savingsTarget, goal }));
    return res.json({ ok: true, reasoning: result.reasoning ?? "" });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function budgetRebalanceHandler(req, res) {
  try {
    const { categories, feedback, monthlyIncome, savingsTarget, goal } = req.body;
    const { nemotronJSON } = await import("../utils/openclaw.js");
    const result = await nemotronJSON(`Adaptive budget AI for a college student. Adjust weekly budget limits based on feedback. Keep total the same. Return ONLY JSON: { "categories": [{ "name": "str", "weeklyBudget": number }], "reasoning": "str" }`, JSON.stringify({ categories, feedback, monthlyIncome, savingsTarget, goal }));
    return res.json({ ok: true, categories: result.categories, reasoning: result.reasoning });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function insightsHandler(req, res) {
  try {
    const { transactions, monthlyIncome, savingsTarget, goal } = req.body;
    const { nemotronJSON } = await import("../utils/openclaw.js");
    const result = await nemotronJSON(`Financial pattern detection AI for college students. Find 3-5 specific actionable insights using actual vendor names and dollar amounts. Return ONLY JSON: { "insights": [{ "id": 1, "type": "recurring|pattern|spike|opportunity|warning", "title": "str", "detail": "str", "amount": 0, "urgency": "high|medium|low", "action": "str or null", "vendors": ["str"] }] }`, JSON.stringify({ transactions: transactions?.slice(0, 20), monthlyIncome, savingsTarget, goal }));
    return res.json({ ok: true, insights: result.insights ?? [] });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function goalsTipHandler(req, res) {
  try {
    const { saved, target, income, surplus, goal } = req.body;
    const { nemotronJSON } = await import("../utils/openclaw.js");
    const result = await nemotronJSON(`Financial coach for a college student. Give ONE specific encouraging insight about their savings progress. Max 2 sentences. Be specific about their numbers. Sound like a caring smart friend. Return JSON: { "tip": "str" }`, JSON.stringify({ saved, target, income, surplus, goal, pct: Math.round((saved/target)*100) }));
    return res.json({ ok: true, tip: result.tip ?? "" });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export function guardrailsHandler(req, res) { res.json({ ok: true, log: getGuardrailLog() }); }

export function healthHandler(req, res) {
  res.json({ ok: true, model: process.env.NEMOTRON_MODEL ?? "not set", nvidia: process.env.NVIDIA_API_KEY ? "✓" : "✗", plaid: process.env.PLAID_CLIENT_ID ? "✓" : "✗", alpaca: process.env.ALPACA_KEY_ID ? "✓" : "✗", timestamp: new Date().toISOString() });
}

export async function plaidLinkTokenHandler(req, res) {
  try {
    const { createLinkToken } = await import("../agents/plaid.js");
    return res.json({ ok: true, linkToken: await createLinkToken(req.query.userId ?? "demo-user") });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function plaidExchangeHandler(req, res) {
  try {
    const { exchangePublicToken } = await import("../agents/plaid.js");
    const { publicToken, userId = "demo-user" } = req.body;
    if (!publicToken) return res.status(400).json({ error: "publicToken required" });
    const accessToken = await exchangePublicToken(publicToken);
    tokenStore.set(userId, accessToken);
    console.log(`[Plaid] Token stored for ${userId}, total: ${tokenStore.size}`);
    return res.json({ ok: true, connected: true, userId });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function plaidTransactionsHandler(req, res) {
  try {
    const { getTransactions, getBalances } = await import("../agents/plaid.js");
    const userId = req.query.userId ?? "demo-user";
    const accessToken = tokenStore.get(userId);
    if (!accessToken) return res.status(400).json({ error: "No Plaid connection" });
    const [transactions, balances] = await Promise.all([getTransactions(accessToken, 30), getBalances(accessToken)]);
    return res.json({ ok: true, transactions, balances });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function portfolioHandler(req, res) {
  try {
    const { getPortfolio } = await import("../agents/alpaca.js");
    return res.json({ ok: true, data: await getPortfolio() });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

export async function ordersHandler(req, res) {
  try {
    const BASE = process.env.ALPACA_PAPER === "false" ? "https://api.alpaca.markets" : "https://paper-api.alpaca.markets";
    const r = await fetch(`${BASE}/v2/orders?limit=10&status=all`, { headers: { "APCA-API-KEY-ID": process.env.ALPACA_KEY_ID, "APCA-API-SECRET-KEY": process.env.ALPACA_SECRET_KEY } });
    const orders = await r.json();
    return res.json({ ok: true, orders: orders.map(o => ({ id: o.id, symbol: o.symbol, notional: o.notional, status: o.status, createdAt: o.created_at })) });
  } catch (err) { return res.status(500).json({ ok: false, error: err.message }); }
}

function buildCurve(principal, riskLevel) {
  const annual = { 1: 0.04, 2: 0.10, 3: 0.15, 4: 0.28, 5: 0.45 }[riskLevel] ?? 0.10;
  const vol = { 1: 0.01, 2: 0.04, 3: 0.09, 4: 0.18, 5: 0.32 }[riskLevel] ?? 0.05;
  const labels = ["Now","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec","1yr"];
  const pts = [{ month: 0, value: principal, label: "Now" }];
  let v = principal;
  for (let i = 1; i <= 12; i++) {
    v = v * (1 + (annual/12) * (1 + Math.sin(i*riskLevel*1.3)*vol*0.4));
    pts.push({ month: i, value: parseFloat(v.toFixed(2)), label: labels[i] });
  }
  const final = pts[12].value;
  return { points: pts, finalValue: parseFloat(final.toFixed(2)), totalGain: parseFloat((final-principal).toFixed(2)), totalGainPct: parseFloat(((final-principal)/principal*100).toFixed(1)) };
}
