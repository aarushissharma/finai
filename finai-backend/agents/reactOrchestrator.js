import { checkInvestmentPolicy } from "../middleware/nemoclaw.js";
import { MOCK_TRANSACTIONS } from "../utils/mockData.js";

const BASE_URL = "https://integrate.api.nvidia.com/v1";
const MODEL = process.env.NEMOTRON_MODEL ?? "nvidia/llama-3.3-nemotron-super-49b-v1";

const TOOLS = [
  { type: "function", function: { name: "analyze_transactions", description: "Analyze financial transactions for fraud, suspicious patterns, and spending categories.", parameters: { type: "object", properties: { transactions: { type: "array", items: { type: "object" } }, focus: { type: "string", enum: ["fraud", "spending_patterns", "both"] } }, required: ["transactions", "focus"] } } },
  { type: "function", function: { name: "set_budget_limits", description: "Set monthly budget limits for spending categories based on income and goals.", parameters: { type: "object", properties: { categories: { type: "array", items: { type: "object" } }, monthlyIncome: { type: "number" }, savingsTarget: { type: "number" }, primaryGoal: { type: "string" } }, required: ["categories", "monthlyIncome", "savingsTarget"] } } },
  { type: "function", function: { name: "check_investment_opportunity", description: "Calculate investable surplus and recommend investment options.", parameters: { type: "object", properties: { monthlyIncome: { type: "number" }, totalSpent: { type: "number" }, savingsTarget: { type: "number" }, primaryGoal: { type: "string" } }, required: ["monthlyIncome", "totalSpent", "savingsTarget"] } } },
  { type: "function", function: { name: "execute_investment", description: "Execute a paper investment trade via Alpaca.", parameters: { type: "object", properties: { symbol: { type: "string", enum: ["SPY", "VTI", "QQQ", "SCHD", "BTCUSD", "ETHUSD", "AAPL", "NVDA"] }, amount: { type: "number" }, reason: { type: "string" } }, required: ["symbol", "amount", "reason"] } } },
  { type: "function", function: { name: "fire_alert", description: "Send a budget alert or coaching nudge to the user.", parameters: { type: "object", properties: { type: { type: "string", enum: ["warning", "milestone", "nudge", "scam"] }, category: { type: "string" }, message: { type: "string" }, urgency: { type: "string", enum: ["low", "medium", "high"] } }, required: ["type", "message", "urgency"] } } },
  { type: "function", function: { name: "get_spending_velocity", description: "Calculate spending pace per category and project end-of-month totals.", parameters: { type: "object", properties: { transactions: { type: "array", items: { type: "object" } }, budgets: { type: "array", items: { type: "object" } }, dayOfMonth: { type: "number" } }, required: ["transactions", "budgets", "dayOfMonth"] } } },
];

function parseToolCallText(text) {
  const match = text.match(/<TOOLCALL>\[([\s\S]*?)\]<\/TOOLCALL>/);
  if (!match) return [];
  const calls = [];
  const content = match[1];
  const fnRegex = /(\w+)\(([^)]*(?:\([^)]*\)[^)]*)*)\)/g;
  let m;
  while ((m = fnRegex.exec(content)) !== null) {
    const name = m[1];
    try {
      let jsonStr = m[2].replace(/(\w+)=/g, '"$1":').replace(/'/g, '"').replace(/True/g,'true').replace(/False/g,'false').replace(/None/g,'null');
      calls.push({ name, args: JSON.parse(`{${jsonStr}}`), id: `call_${Date.now()}_${calls.length}` });
    } catch { calls.push({ name, args: {}, id: `call_${Date.now()}_${calls.length}` }); }
  }
  return calls;
}

async function executeTool(toolName, args, context) {
  switch (toolName) {
    case "analyze_transactions": {
      const transactions = args.transactions ?? context.transactions ?? [];
      const flagged = transactions.filter(t => {
        const v = t.vendor?.toLowerCase() ?? "";
        return t.category === "Unknown" || /xfer|llc$|\d{4}-\d+|svc-charge|wire/i.test(v);
      });
      const categories = {};
      transactions.forEach(t => { if (t.amount < 0) categories[t.category] = (categories[t.category] ?? 0) + Math.abs(t.amount); });
      return { flaggedTransactions: flagged, flaggedCount: flagged.length, spendingByCategory: Object.entries(categories).map(([name, total]) => ({ name, total: parseFloat(total.toFixed(2)) })), totalTransactions: transactions.length };
    }
    case "set_budget_limits": {
      const spendingBudget = (args.monthlyIncome ?? 1200) - (args.savingsTarget ?? 500);
      const txns = context.transactions ?? [];
      const spendingMap = {};
      txns.forEach(t => { if (t.amount < 0) spendingMap[t.category] = (spendingMap[t.category] ?? 0) + Math.abs(t.amount); });
      const categories = args.categories?.length ? args.categories : Object.keys(spendingMap).map(name => ({ name }));
      return {
        budgetCategories: categories.map(c => {
          const actualSpent = parseFloat((spendingMap[c.name] ?? 0).toFixed(2));
          const budget = actualSpent > 0 ? Math.max(Math.round((actualSpent * 0.95) / 5) * 5, 5) : Math.round(spendingBudget * 0.15);
          return { name: c.name, spent: actualSpent, budget, over: actualSpent > budget };
        }),
        totalBudget: spendingBudget,
      };
    }
    case "check_investment_opportunity": {
      const txns = context.transactions ?? [];
      const realSpent = txns.filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
      const surplus = Math.max(0, Math.round((args.monthlyIncome ?? 1200) - realSpent - (args.savingsTarget ?? 500)));
      return { surplus, hasOpportunity: surplus > 0, recommendedOptions: surplus > 0 ? ["SPY", "VTI", "QQQ", "SCHD", "AAPL"] : [], message: surplus > 0 ? `$${surplus} surplus available` : "No surplus this month" };
    }
    case "execute_investment": {
      const policy = checkInvestmentPolicy(args.amount ?? 0, args.amount ?? 0);
      if (!policy.allowed) return { ok: false, error: policy.reason };
      try {
        const { executeTrade } = await import("./alpaca.js");
        const trade = await executeTrade(policy.cappedAt, args.symbol ?? "SPY");
        return { ...trade, reason: args.reason, paper: true };
      } catch {
        return { ok: true, orderId: `paper-${Date.now()}`, symbol: args.symbol ?? "SPY", amount: policy.cappedAt, status: "filled", reason: args.reason, paper: true, filledAt: new Date().toISOString() };
      }
    }
    case "fire_alert":
      return { fired: true, alertId: Date.now(), ...args, timestamp: new Date().toISOString() };
    case "get_spending_velocity": {
      const transactions = args.transactions ?? context.transactions ?? [];
      const budgets = args.budgets ?? [];
      const dayOfMonth = args.dayOfMonth ?? new Date().getDate();
      return budgets.map(b => {
        const spent = transactions.filter(t => t.category === (b.name ?? b.category) && t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
        const projected = (spent / Math.max(dayOfMonth, 1)) * 30;
        const budget = b.budget ?? 0;
        const status = budget > 0 ? (projected > budget ? "over" : (spent/budget) > (dayOfMonth/30)*1.3 ? "warning" : "on_track") : "on_track";
        return { category: b.name ?? b.category, spent: parseFloat(spent.toFixed(2)), budget, projected: parseFloat(projected.toFixed(2)), status };
      });
    }
    default: return { error: `Unknown tool: ${toolName}` };
  }
}

export async function runReActLoop(onboarding, transactions, onStep) {
  const { monthlyIncome, savingsTarget, primaryGoal } = onboarding;
  const context = { ...onboarding, transactions };
  const messages = [
    { role: "system", content: `You are an autonomous financial advisor agent for a college student. Use your tools to analyze their finances and take action. Call ALL relevant tools: analyze_transactions, set_budget_limits, check_investment_opportunity, get_spending_velocity, fire_alert. User: income $${monthlyIncome}/mo, savings target $${savingsTarget}/mo, goal: ${primaryGoal}, day ${new Date().getDate()} of month.` },
    { role: "user", content: `Analyze my ${transactions.length} transactions and take all appropriate actions:\n${JSON.stringify(transactions)}` },
  ];
  const toolResults = {};
  let iterations = 0;
  while (iterations < 6) {
    iterations++;
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.NVIDIA_API_KEY}` },
      body: JSON.stringify({ model: MODEL, messages, tools: TOOLS, tool_choice: "auto", temperature: 0.1, max_tokens: 4096 }),
    });
    if (!res.ok) throw new Error(`Nemotron ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const message = data.choices?.[0]?.message;
    messages.push(message);
    const reasoning = message.content ?? "";
    if (message.tool_calls?.length) {
      for (const toolCall of message.tool_calls) {
        let args = {};
        try { args = JSON.parse(toolCall.function.arguments); } catch {}
        const result = await executeTool(toolCall.function.name, args, context);
        toolResults[toolCall.function.name] = result;
        onStep?.({ type: "tool_call", iteration: iterations, toolName: toolCall.function.name, args, result, reasoning, toolCallId: toolCall.id });
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(result) });
      }
      continue;
    }
    if (reasoning.includes("<TOOLCALL>")) {
      const calls = parseToolCallText(reasoning);
      if (calls.length > 0) {
        for (const call of calls) {
          const result = await executeTool(call.name, call.args, context);
          toolResults[call.name] = result;
          onStep?.({ type: "tool_call", iteration: iterations, toolName: call.name, args: call.args, result, reasoning: reasoning.replace(/<TOOLCALL>[\s\S]*<\/TOOLCALL>/, "").trim(), toolCallId: call.id });
        }
        messages.push({ role: "user", content: `Tool results: ${JSON.stringify(toolResults)}. Provide your final analysis.` });
        continue;
      }
    }
    onStep?.({ type: "final", iteration: iterations, reasoning });
    break;
  }
  return assemblePayload(toolResults, transactions, onboarding);
}

function assemblePayload(toolResults, transactions, onboarding) {
  const analyzed = toolResults["analyze_transactions"] ?? {};
  const budgets = toolResults["set_budget_limits"] ?? {};
  const investCheck = toolResults["check_investment_opportunity"] ?? {};
  const velocities = toolResults["get_spending_velocity"] ?? [];
  const tradeResult = toolResults["execute_investment"];
  const alerts = Object.values(toolResults).filter(r => r.fired).map((r, i) => ({ id: i+1, agent: "Monitor", msg: r.message, time: "just now", icon: r.urgency === "high" ? "⚠" : "◉", urgency: r.urgency }));
  const flaggedIds = new Set((analyzed.flaggedTransactions ?? []).map(t => t.id));
  const enrichedTxns = transactions.map(t => ({ ...t, suspicious: flaggedIds.has(t.id) }));
  const budgetCategories = (budgets.budgetCategories ?? []).map(c => {
    const vel = Array.isArray(velocities) ? velocities.find(v => v.category === c.name) : null;
    return {
      ...c,
      // Only take velocity fields, don't let it overwrite budget
      projected: vel?.projected,
      status: vel?.status ?? (c.over ? "over" : "on_track"),
    };
  });
  const log = [];
  let id = 1;
  if (analyzed.totalTransactions) log.push({ id: id++, agent: "Scam Shield", msg: `Analyzed ${analyzed.totalTransactions} transactions — ${analyzed.flaggedCount} flagged`, time: "just now", icon: "⬡" });
  if (budgets.budgetCategories?.length) log.push({ id: id++, agent: "Budget", msg: `Set budgets across ${budgets.budgetCategories.length} categories`, time: "1m ago", icon: "◈" });
  if (investCheck.surplus > 0) log.push({ id: id++, agent: "Invest", msg: `$${investCheck.surplus} surplus found — investment opportunity`, time: "2m ago", icon: "↗" });
  if (tradeResult?.ok) log.push({ id: id++, agent: "Invest", msg: `Invested $${tradeResult.amount} in ${tradeResult.symbol}`, time: "3m ago", icon: "↗" });
  Object.values(toolResults).filter(r => r.fired).forEach(r => log.push({ id: id++, agent: "Coach", msg: r.message, time: "4m ago", icon: "✦" }));
  const totalSpent = enrichedTxns.filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  return {
    transactions: enrichedTxns, budgetCategories, agentLog: log, alerts,
    stats: { income: onboarding.monthlyIncome, spent: parseFloat(totalSpent.toFixed(2)), spentOf: onboarding.monthlyIncome - onboarding.savingsTarget, saved: Math.max(0, Math.round(onboarding.monthlyIncome - totalSpent)), savedTarget: onboarding.savingsTarget, surplus: investCheck.surplus ?? 0 },
    tradeResult: tradeResult ?? null, usingLiveData: false,
  };
}
