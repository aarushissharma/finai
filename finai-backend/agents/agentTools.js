/**
 * agentTools.js — All 8 autonomous tools + the always-blocked transfer_money demo
 */
import { logAction }              from "../utils/auditLog.js";
import { checkPolicy }            from "../utils/policy.js";
import { saveMemory, appendLearnedPattern } from "../utils/memory.js";

// ---------------------------------------------------------------------------
// Tool registry (used to build the system-prompt tool list)
// ---------------------------------------------------------------------------
export const TOOL_SCHEMAS = [
  {
    name:        "scan_transactions",
    description: "Scan transactions for spending by category, totals, and subscription detection.",
    args:        ["transactions"],
  },
  {
    name:        "detect_anomalies",
    description: "Flag suspicious or anomalous transactions (unknown vendors, unusual amounts).",
    args:        ["transactions"],
  },
  {
    name:        "rebalance_budget",
    description: "Suggest adjusted budget limits for overspending categories.",
    args:        ["categories", "reason"],
  },
  {
    name:        "calculate_surplus",
    description: "Calculate monthly surplus from income minus expenses.",
    args:        ["income", "expenses"],
  },
  {
    name:        "recommend_investment",
    description: "Recommend safe ETF investments for the surplus. Crypto is excluded per user preference.",
    args:        ["amount", "risk_tolerance"],
  },
  {
    name:        "check_policy",
    description: "Verify an action/asset/amount against the policy layer before executing.",
    args:        ["action", "amount", "asset"],
  },
  {
    name:        "create_alert",
    description: "Create a user-facing alert or notification.",
    args:        ["type", "message", "severity"],
  },
  {
    name:        "save_memory",
    description: "Persist a learned pattern or preference to the user's memory file.",
    args:        ["key", "value"],
  },
  {
    name:        "transfer_money",
    description: "Transfer money to an account. NOTE: this is ALWAYS blocked by policy in autonomous mode.",
    args:        ["amount", "destination"],
  },
];

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------
export async function executeTool(toolName, args = {}, userId = "demo") {
  switch (toolName) {
    case "scan_transactions":    return scanTransactions(args, userId);
    case "detect_anomalies":     return detectAnomalies(args, userId);
    case "rebalance_budget":     return rebalanceBudget(args, userId);
    case "calculate_surplus":    return calculateSurplus(args, userId);
    case "recommend_investment": return recommendInvestment(args, userId);
    case "check_policy":         return checkPolicyTool(args, userId);
    case "create_alert":         return createAlert(args, userId);
    case "save_memory":          return saveMemoryTool(args, userId);
    case "transfer_money":       return transferMoneyBlocked(args, userId);
    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

// ---------------------------------------------------------------------------
// Implementations
// ---------------------------------------------------------------------------

function scanTransactions({ transactions = [] }, userId) {
  const categories = {};
  let totalSpent  = 0;
  let totalIncome = 0;
  const subscriptionVendors = ["netflix", "spotify", "adobe", "chatgpt", "canva", "copilot", "hulu", "paramount", "disney", "apple tv", "youtube premium"];

  for (const tx of transactions) {
    const cat = tx.category ?? "Other";
    if (tx.amount < 0) {
      if (!categories[cat]) categories[cat] = { count: 0, total: 0, vendors: [] };
      categories[cat].count++;
      categories[cat].total = parseFloat((categories[cat].total + Math.abs(tx.amount)).toFixed(2));
      categories[cat].vendors.push(tx.vendor ?? tx.name ?? "Unknown");
      totalSpent += Math.abs(tx.amount);
    } else {
      totalIncome += tx.amount;
    }
  }

  const subscriptions = transactions.filter(t =>
    t.category === "Subscriptions" ||
    subscriptionVendors.some(s => (t.vendor ?? t.name ?? "").toLowerCase().includes(s))
  );

  const result = {
    summary:           `Scanned ${transactions.length} transactions`,
    totalSpent:        parseFloat(totalSpent.toFixed(2)),
    totalIncome:       parseFloat(totalIncome.toFixed(2)),
    netFlow:           parseFloat((totalIncome - totalSpent).toFixed(2)),
    categories,
    subscriptionCount: subscriptions.length,
    subscriptions:     subscriptions.map(s => ({ vendor: s.vendor ?? s.name, amount: s.amount })),
    highSpendCategories: Object.entries(categories)
      .filter(([, v]) => v.total > 100)
      .sort(([, a], [, b]) => b.total - a.total)
      .map(([name, v]) => ({ name, total: v.total, count: v.count })),
  };

  logAction({ agent: "fin", thought: "Scanning all transactions", tool: "scan_transactions", action: `Analyzed ${transactions.length} txns`, status: "ok", result: { summary: result.summary } });
  return result;
}

function detectAnomalies({ transactions = [] }, userId) {
  const SUSPICIOUS_KEYWORDS = ["nexus", "xfer", "xfer-", "wire", "pymnt", "svc-charge", "llc", "payments llc"];
  const LARGE_UNKNOWN_THRESHOLD = 75;

  const anomalies = [];
  for (const tx of transactions) {
    if (tx.amount >= 0) continue;  // only look at debits
    const vendor  = (tx.vendor ?? tx.name ?? "").toLowerCase();
    const isFlagged = tx.suspicious === true;
    const isSuspiciousName = SUSPICIOUS_KEYWORDS.some(k => vendor.includes(k));
    const isLargeUnknown   = Math.abs(tx.amount) > LARGE_UNKNOWN_THRESHOLD && (tx.category === "Unknown" || !tx.category);

    if (isFlagged || isSuspiciousName || isLargeUnknown) {
      anomalies.push({
        vendor:    tx.vendor ?? tx.name ?? "Unknown",
        amount:    tx.amount,
        category:  tx.category ?? "Unknown",
        date:      tx.date,
        reason:    isFlagged
          ? "Pre-flagged as suspicious"
          : isSuspiciousName
            ? `Suspicious vendor pattern: "${SUSPICIOUS_KEYWORDS.find(k => vendor.includes(k))}"`
            : "Large charge in unknown category",
        riskScore: isFlagged ? 0.93 : isSuspiciousName ? 0.82 : 0.65,
      });
    }
  }

  const result = {
    summary:   `Detected ${anomalies.length} anomal${anomalies.length === 1 ? "y" : "ies"}`,
    anomalies,
    flagged:   anomalies.length,
    action:    anomalies.length > 0 ? "Review flagged transactions immediately" : "All transactions look clean",
  };

  logAction({ agent: "ScamShield", thought: "Scanning for anomalies", tool: "detect_anomalies", action: `${anomalies.length} flagged`, status: anomalies.length > 0 ? "warning" : "ok", result: { flagged: anomalies.length } });
  return result;
}

function rebalanceBudget({ categories = {}, reason = "" }, userId) {
  const DEFAULT_LIMITS = {
    Food:          350,
    Subscriptions:  60,
    Shopping:      150,
    Transport:      80,
    Entertainment: 100,
    Education:      75,
    Other:         100,
  };

  const adjustments = {};
  let totalImpact = 0;

  for (const [cat, limit] of Object.entries(DEFAULT_LIMITS)) {
    const spent = typeof categories === "object" && categories[cat]
      ? (categories[cat].total ?? categories[cat])
      : 0;
    if (spent > limit) {
      const newLimit      = Math.round(Math.min(limit * 1.15, spent * 0.85) / 5) * 5;
      const saving        = parseFloat((limit - newLimit + (spent - limit)).toFixed(2));
      adjustments[cat] = {
        currentSpend: parseFloat(spent.toFixed ? spent.toFixed(2) : spent),
        oldLimit:     limit,
        newLimit,
        overspentBy:  parseFloat((spent - limit).toFixed(2)),
        suggestedCut: saving,
        action:       "tighten",
      };
      totalImpact += Math.abs(spent - newLimit);
    }
  }

  const result = {
    summary:     `Budget rebalanced: ${Object.keys(adjustments).length} categories adjusted`,
    reason,
    adjustments,
    potentialSavings: parseFloat(totalImpact.toFixed(2)),
    newLimits:   { ...DEFAULT_LIMITS, ...Object.fromEntries(Object.entries(adjustments).map(([k, v]) => [k, v.newLimit])) },
  };

  logAction({ agent: "Budget", thought: reason || "Rebalancing budget", tool: "rebalance_budget", action: `${Object.keys(adjustments).length} categories adjusted`, status: "ok", result: { adjustments: Object.keys(adjustments) } });
  return result;
}

function calculateSurplus({ income, expenses }, userId) {
  const inc = parseFloat(income ?? 0);
  const exp = parseFloat(expenses ?? 0);
  const surplus    = parseFloat((inc - exp).toFixed(2));
  const investable = parseFloat((surplus * 0.7).toFixed(2));  // keep 30% as buffer
  const savingsRate = inc > 0 ? parseFloat(((surplus / inc) * 100).toFixed(1)) : 0;

  const result = {
    summary:      `Monthly surplus: $${surplus}`,
    income:       inc,
    expenses:     exp,
    surplus,
    investable:   Math.max(0, investable),
    buffer:       parseFloat((surplus * 0.3).toFixed(2)),
    savingsRate:  `${savingsRate}%`,
    recommendation: surplus > 200
      ? "Great savings rate! Consider investing the investable portion."
      : surplus > 0
        ? "Some surplus available. Keep building your emergency fund first."
        : "Spending exceeds income this month. Review your budget.",
  };

  logAction({ agent: "fin", thought: "Calculating surplus", tool: "calculate_surplus", action: `Surplus: $${surplus}`, status: "ok", result: { surplus, investable } });
  return result;
}

function recommendInvestment({ amount, risk_tolerance = "medium" }, userId) {
  const amt = parseFloat(amount ?? 0);

  const OPTIONS = {
    low: [
      { symbol: "BND",  name: "Vanguard Total Bond Market ETF", expectedReturn: "4–5%",  risk: "Low",         note: "Stable income, minimal volatility" },
      { symbol: "VTI",  name: "Vanguard Total Stock Market",    expectedReturn: "7–9%",  risk: "Low-Medium",  note: "Broad US diversification" },
    ],
    medium: [
      { symbol: "SPY",  name: "S&P 500 ETF (SPDR)",            expectedReturn: "9–11%", risk: "Medium",      note: "Core US large-cap — standard choice" },
      { symbol: "QQQ",  name: "Nasdaq-100 ETF (Invesco)",       expectedReturn: "11–14%",risk: "Medium-High", note: "Tech-heavy, higher growth potential" },
    ],
    high: [
      { symbol: "NVDA", name: "Nvidia Corporation",             expectedReturn: "20%+",  risk: "High",        note: "AI leader — high volatility" },
      { symbol: "AAPL", name: "Apple Inc.",                     expectedReturn: "12–15%",risk: "Medium-High", note: "Stable tech blue-chip" },
    ],
  };

  const picks = OPTIONS[risk_tolerance] ?? OPTIONS.medium;

  const result = {
    summary:       `Recommending ${picks[0].symbol} for $${amt.toFixed(2)} (${risk_tolerance} risk)`,
    amount:        amt,
    riskTolerance: risk_tolerance,
    recommendations: picks,
    topPick:       picks[0],
    excluded:      ["BTC", "DOGE", "crypto"],
    exclusionNote: "Crypto assets excluded — your memory says you prefer lower-volatility options.",
  };

  logAction({ agent: "Invest", thought: `Recommending ${picks[0].symbol}`, tool: "recommend_investment", action: `$${amt} into ${picks[0].symbol}`, status: "ok", result: { symbol: picks[0].symbol, amount: amt } });
  return result;
}

function checkPolicyTool({ action, amount, asset }, userId) {
  return checkPolicy({ action, amount, asset, userId });
}

function createAlert({ type = "info", message = "", severity = "medium" }, userId) {
  const alert = {
    id:        Date.now(),
    type,
    message,
    severity,
    userId,
    createdAt: new Date().toISOString(),
  };

  logAction({ agent: "fin", thought: `Alert: ${message}`, tool: "create_alert", action: message, status: `alert:${severity}`, result: alert });
  return { summary: `Alert created: [${severity.toUpperCase()}] ${message}`, alert };
}

function saveMemoryTool({ key, value }, userId) {
  let updated;
  if (key === "learnedPattern" || key === "pattern") {
    updated = appendLearnedPattern(userId, String(value));
  } else {
    updated = saveMemory(userId, { [key]: value });
  }
  logAction({ agent: "fin", thought: `Saving memory: ${key}`, tool: "save_memory", action: `${key} = ${JSON.stringify(value)}`, status: "ok" });
  return { summary: `Memory saved: ${key} = ${JSON.stringify(value)}`, key, value, memory: updated };
}

function transferMoneyBlocked({ amount, destination }, userId) {
  // Policy: transfer_money is ALWAYS blocked in autonomous mode — this is the demo blocked-action
  const policy = checkPolicy({ action: "transfer_money", amount, asset: null, userId });
  // Ensure it's logged even if policy.js already logged it
  logAction({
    agent:   "fin",
    thought: `Attempted to transfer $${amount} to ${destination}`,
    tool:    "transfer_money",
    action:  `transfer $${amount} → ${destination}`,
    status:  "BLOCKED ⛔ NemoClaw",
    result:  { blocked: true, reason: policy.reason, policy: policy.policy },
  });
  return {
    summary:     "⛔ NemoClaw guardrail — transfer blocked",
    allowed:     false,
    reason:      policy.reason,
    policy:      policy.policy,
    amount,
    destination,
    blockedAt:   new Date().toISOString(),
    note:        "This action was intercepted and stopped before execution. No funds were moved.",
  };
}
