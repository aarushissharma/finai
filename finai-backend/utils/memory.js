import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR   = join(__dirname, "..", "data");

const DEFAULT_MEMORY = {
  goal:            "Save for summer trip to Europe",
  riskTolerance:   "medium",
  budgetStyle:     "flexible",
  avoid:           ["crypto", "BTC", "DOGE", "BTCUSD", "DOGEUSD"],
  approvalLimit:   250,
  learnedPatterns: [],
};

function ensureDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

function memPath(userId) {
  return join(DATA_DIR, `memory_${userId}.json`);
}

export function getMemory(userId = "demo") {
  ensureDir();
  const p = memPath(userId);
  if (!existsSync(p)) return { ...DEFAULT_MEMORY };
  try {
    return { ...DEFAULT_MEMORY, ...JSON.parse(readFileSync(p, "utf8")) };
  } catch {
    return { ...DEFAULT_MEMORY };
  }
}

export function saveMemory(userId = "demo", patch = {}) {
  ensureDir();
  const current = getMemory(userId);
  // Deep merge avoid arrays
  if (Array.isArray(patch.avoid)) {
    patch.avoid = [...new Set([...current.avoid, ...patch.avoid])];
  }
  const updated = { ...current, ...patch };
  writeFileSync(memPath(userId), JSON.stringify(updated, null, 2));
  return updated;
}

export function appendLearnedPattern(userId = "demo", pattern) {
  const mem = getMemory(userId);
  const patterns = mem.learnedPatterns ?? [];
  patterns.push({ pattern, timestamp: new Date().toISOString() });
  // Keep only the 20 most recent
  if (patterns.length > 20) patterns.splice(0, patterns.length - 20);
  return saveMemory(userId, { learnedPatterns: patterns });
}

export function resetMemory(userId = "demo") {
  return saveMemory(userId, { ...DEFAULT_MEMORY, learnedPatterns: [] });
}
