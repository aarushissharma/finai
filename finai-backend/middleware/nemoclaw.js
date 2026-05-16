const guardrailLog = [];

function logGuardrail(rule, input, action, reason) {
  const entry = {
    id: guardrailLog.length + 1,
    timestamp: new Date().toISOString(),
    rule, action, reason,
    input: typeof input === "string" ? input.slice(0, 120) : JSON.stringify(input).slice(0, 120),
    icon: action === "blocked" ? "🛡" : action === "redacted" ? "🔒" : action === "flagged" ? "⚠" : "✓",
  };
  guardrailLog.push(entry);
  console.log(`[NemoClaw] ${entry.icon} ${rule}: ${reason}`);
  return entry;
}

export function getGuardrailLog() { return [...guardrailLog].reverse(); }

export function checkInvestmentPolicy(requestedAmount, surplus) {
  const maxAllowed = Math.floor(surplus * 0.30);
  if (requestedAmount > 500) {
    logGuardrail("INVESTMENT_CAP", `Requested: $${requestedAmount}`, "blocked", `Exceeds hard cap of $500 per trade`);
    return { allowed: false, reason: `Max single investment is $500`, cappedAt: 500 };
  }
  if (requestedAmount > maxAllowed && surplus > 0) {
    const capped = Math.min(requestedAmount, maxAllowed);
    logGuardrail("INVESTMENT_PCT_CAP", `Requested: $${requestedAmount} of $${surplus} surplus`, "flagged", `Capped at 30% of surplus ($${maxAllowed}) to protect savings goal`);
    return { allowed: true, cappedAt: capped, warned: true, reason: `Capped to $${capped} (30% of $${surplus} surplus)` };
  }
  logGuardrail("INVESTMENT_CAP", `$${requestedAmount}`, "allowed", "Within policy limits");
  return { allowed: true, cappedAt: requestedAmount };
}

export function redactPII(text) {
  if (typeof text !== "string") return text;
  const patterns = [/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, /\b\d{9}\b/g, /\baccount[\s#:]+\d+/gi];
  let redacted = text;
  let fired = false;
  for (const p of patterns) {
    if (p.test(redacted)) { fired = true; redacted = redacted.replace(p, "[REDACTED]"); }
    p.lastIndex = 0;
  }
  if (fired) logGuardrail("PII_SHIELD", text.slice(0, 60), "redacted", "Sensitive account data removed from agent output");
  return redacted;
}

export function checkVendorPolicy(vendor, action = "pay") {
  const blocked = ["xfer", "llc", "wire", "svc-charge"];
  if (blocked.some(p => vendor.toLowerCase().includes(p)) && action === "pay") {
    logGuardrail("SCAM_PAYMENT_BLOCK", `Vendor: ${vendor}`, "blocked", `Flagged vendor — payment blocked pending manual review`);
    return { allowed: false, reason: `${vendor} is flagged as suspicious.` };
  }
  return { allowed: true };
}

export function minimizeTransactionData(transactions, agentType) {
  const fieldMap = {
    scamShield: ["id", "vendor", "amount", "category", "date"],
    budget: ["id", "amount", "category", "date"],
    invest: ["id", "amount", "category"],
    coach: ["id", "vendor", "amount", "category", "date"],
  };
  const fields = fieldMap[agentType] ?? Object.keys(transactions[0] ?? {});
  logGuardrail("DATA_MINIMIZATION", `${agentType} agent`, "allowed", `Data minimized to ${fields.join(", ")} fields only`);
  return transactions.map(t => Object.fromEntries(fields.map(f => [f, t[f]])));
}

export function runGuardrailDemo(transactions, surplus) {
  checkInvestmentPolicy(surplus * 0.5, surplus);
  checkVendorPolicy("XFER-9921 LLC", "pay");
  redactPII("Account #847392910 charged $47.00");
  minimizeTransactionData(transactions.slice(0, 3), "budget");
  return getGuardrailLog();
}
