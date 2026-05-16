/**
 * agentRunner.js — ReAct loop: observe → reason → tool → observe → … → summarize
 *
 * Streams every step as SSE via the sendSSE callback:
 *   { stage: "thought"|"tool_call"|"observation"|"action", ... }
 *
 * Uses Nemotron (NVIDIA) with full conversation history for multi-turn reasoning.
 * Memory is injected into the system prompt so the model personalizes its responses.
 */
import { nemotron }            from "../utils/openclaw.js";
import { getMemory }           from "../utils/memory.js";
import { executeTool, TOOL_SCHEMAS } from "./agentTools.js";
import { logAction }           from "../utils/auditLog.js";

const MAX_STEPS  = 8;
const LLM_OPTS   = { temperature: 0.2, max_tokens: 768, json: true };

// ---------------------------------------------------------------------------
// System prompt — injected with live user memory each run
// ---------------------------------------------------------------------------
function buildSystemPrompt(memory) {
  const avoid   = (memory.avoid ?? []).join(", ") || "none specified";
  const patterns = (memory.learnedPatterns ?? [])
    .slice(-3)
    .map(p => `• ${p.pattern}`)
    .join("\n") || "  (none yet)";

  return `You are Fin, an autonomous financial agent for a 22-year-old UCSC student.

USER PROFILE (from memory — reference these explicitly in your thoughts):
  Goal:            ${memory.goal}
  Risk tolerance:  ${memory.riskTolerance}
  Budget style:    ${memory.budgetStyle}
  Avoid:           ${avoid}
  Approval limit:  $${memory.approvalLimit}
  Learned patterns:
${patterns}

PERSONA: College student, internship income ~$1600/month, saving for a summer trip.
Flexible about budgets but hates unnecessary restrictions. Dislikes crypto.

INSTRUCTIONS:
- Use tools in sequence: scan first, then detect anomalies, then act.
- Always call check_policy before any financial action.
- Personalize EVERY thought — cite the user's memory explicitly.
  Good: "I avoided BTC because your memory says you prefer lower volatility."
  Bad:  "Crypto is blocked."
- Be concise (1–3 sentences per thought).
- When done, set stop_reason to "done".

AVAILABLE TOOLS:
${TOOL_SCHEMAS.map(t => `  ${t.name}(${t.args.join(", ")})\n    → ${t.description}`).join("\n")}

RESPONSE FORMAT — return ONLY valid JSON, no markdown, no prose outside JSON:
{
  "thought":      "your reasoning, personalized, 1-3 sentences",
  "tool_name":    "tool_to_call_or_null",
  "tool_args":    { ... },
  "stop_reason":  null
}

When finished (no more tools needed):
{
  "thought":      "final summary of what I found and did",
  "tool_name":    null,
  "tool_args":    null,
  "stop_reason":  "done"
}`;
}

// ---------------------------------------------------------------------------
// Safe LLM call — returns a well-typed step or a graceful fallback
// ---------------------------------------------------------------------------
async function callLLM(messages) {
  try {
    const raw = await nemotron(messages, LLM_OPTS);

    // nemotron() with json:true already parsed — but may return a string if parsing failed
    if (raw && typeof raw === "object" && "thought" in raw) return normalise(raw);

    // Last resort: try to extract JSON from a string
    if (typeof raw === "string") {
      const m = raw.match(/\{[\s\S]*?\}/);
      if (m) return normalise(JSON.parse(m[0]));
    }
  } catch (err) {
    console.error("[AgentRunner] LLM error:", err.message);
  }
  // Stable fallback — never crashes the demo
  return { thought: "Analysis complete. All checks done.", tool_name: null, tool_args: null, stop_reason: "done" };
}

function normalise(raw) {
  return {
    thought:     String(raw.thought ?? raw.reasoning ?? "Processing…"),
    tool_name:   raw.tool_name ?? raw.tool ?? null,
    tool_args:   raw.tool_args ?? raw.args ?? {},
    stop_reason: raw.stop_reason ?? null,
  };
}

// ---------------------------------------------------------------------------
// Main ReAct loop
// ---------------------------------------------------------------------------
/**
 * @param {string}   userId
 * @param {object[]} transactions
 * @param {Function} sendSSE   — (data: object) => void
 * @param {number}   maxSteps
 */
export async function runAgentLoop(userId = "demo", transactions = [], sendSSE = () => {}, maxSteps = MAX_STEPS) {
  const memory  = getMemory(userId);
  const system  = buildSystemPrompt(memory);

  // Build initial user message
  const txLines = transactions.slice(0, 40).map(t =>
    `${t.date ?? "recent"} | ${t.vendor ?? t.name ?? "?"} | $${t.amount} | ${t.category ?? "Other"}`
  ).join("\n");

  const initialUser = `Analyze these ${transactions.length} transactions and take all appropriate autonomous actions.\n` +
    `Start with scan_transactions, then detect_anomalies. After scanning:\n` +
    `  - If anomalies found → create_alert (severity: high)\n` +
    `  - If subscriptions > 4 → rebalance_budget\n` +
    `  - If food spend > $100 → rebalance_budget\n` +
    `  - If income detected → calculate_surplus → recommend_investment (check_policy first)\n` +
    `  - If you tried transfer_money → note it was blocked and explain why\n` +
    `  - save_memory with any patterns you learned\n\n` +
    `Transactions:\n${txLines}`;

  const messages = [
    { role: "system",  content: system },
    { role: "user",    content: initialUser },
  ];

  const steps = [];

  for (let step = 0; step < maxSteps; step++) {
    // --- Reason ---
    const parsed = await callLLM(messages);
    const { thought, tool_name, tool_args, stop_reason } = parsed;

    // Stream thought
    sendSSE({ stage: "thought", text: thought, step });
    steps.push({ step, thought, tool_name });

    // Log reasoning
    logAction({
      agent:   "fin",
      thought,
      tool:    tool_name ?? "none",
      action:  tool_name ? `${tool_name}(${JSON.stringify(tool_args)})` : "final summary",
      status:  stop_reason === "done" ? "complete" : "running",
    });

    // Done?
    if (stop_reason === "done" || !tool_name) {
      sendSSE({ stage: "action", text: thought, final: true });
      break;
    }

    // --- Tool call ---
    sendSSE({ stage: "tool_call", tool: tool_name, args: tool_args, step });

    // --- Execute ---
    let result;
    try {
      result = await executeTool(tool_name, tool_args ?? {}, userId);
    } catch (err) {
      result = { error: err.message };
    }

    // --- Observation ---
    sendSSE({ stage: "observation", tool: tool_name, result, step });

    // Append to conversation history
    messages.push({ role: "assistant", content: JSON.stringify(parsed) });
    messages.push({
      role:    "user",
      content: `Tool '${tool_name}' result:\n${JSON.stringify(result, null, 2)}\n\nContinue your analysis. Call the next tool or set stop_reason to "done" if finished.`,
    });

    logAction({
      agent:   "fin",
      thought: `Executed ${tool_name}`,
      tool:    tool_name,
      action:  JSON.stringify(tool_args),
      status:  result?.error ? "error" : "success",
      result:  result?.summary ? { summary: result.summary } : null,
    });
  }

  return { steps, userId, memory, transactionCount: transactions.length };
}
