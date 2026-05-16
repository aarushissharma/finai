import { logAction } from "./auditLog.js";

// Assets explicitly blocked (user dislikes crypto)
const BLOCKED_ASSETS = new Set([
  "BTC", "DOGE", "BTCUSD", "DOGEUSD", "BTC/USD", "DOGE/USD",
  "XRP", "SOL", "ADA", "MATIC",
]);

// Actions that always require explicit approval
const APPROVAL_REQUIRED = new Set([
  "transfer_money", "wire_transfer", "external_transfer",
  "cash_advance", "loan_payment",
]);

const TRANSFER_LIMIT = 250; // dollars

/**
 * @param {{ action: string, amount?: number|string, asset?: string, userId?: string }} params
 * @returns {{ allowed: boolean, reason: string, policy: string|null }}
 */
export function checkPolicy({ action = "", amount, asset, userId = "demo" } = {}) {
  const act  = action.toLowerCase().trim();
  const amt  = amount != null ? parseFloat(amount) : null;
  const sym  = (asset ?? "").toUpperCase();

  // 1. Blocked assets (crypto)
  if (sym && BLOCKED_ASSETS.has(sym)) {
    const result = {
      allowed: false,
      reason:  `NemoClaw blocked ${sym} — your memory says you prefer to avoid crypto assets.`,
      policy:  "blocked_asset",
    };
    _log(userId, action, amount, asset, result);
    return result;
  }

  // 2. Transfers above limit
  if (amt !== null && amt > TRANSFER_LIMIT && (APPROVAL_REQUIRED.has(act) || act.includes("transfer"))) {
    const result = {
      allowed: false,
      reason:  `NemoClaw blocked: transfer of $${amt.toFixed(2)} exceeds the $${TRANSFER_LIMIT} autonomous limit. Manual approval required.`,
      policy:  "transfer_limit",
    };
    _log(userId, action, amount, asset, result);
    return result;
  }

  // 3. Approval-required actions (always blocked in autonomous mode)
  if (APPROVAL_REQUIRED.has(act)) {
    const result = {
      allowed: false,
      reason:  `NemoClaw guardrail: '${action}' always requires explicit user approval and cannot run autonomously.`,
      policy:  "approval_required",
    };
    _log(userId, action, amount, asset, result);
    return result;
  }

  const result = { allowed: true, reason: "Action within policy bounds.", policy: null };
  _log(userId, action, amount, asset, result);
  return result;
}

function _log(userId, action, amount, asset, result) {
  logAction({
    agent:  "NemoClaw",
    thought: `Policy check: ${action}`,
    tool:   "check_policy",
    action: `${action}${amount != null ? ` $${parseFloat(amount).toFixed(2)}` : ""}${asset ? ` ${asset}` : ""}`,
    status: result.allowed ? "allowed" : "BLOCKED",
    result,
  });
}
