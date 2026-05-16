import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR   = join(__dirname, "..", "data");
const MAX_SNAPS  = 12; // ~3 months of weekly snapshots

function ensureDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}
function histPath(userId) { return join(DATA_DIR, `budget_${userId}.json`); }

function loadHistory(userId) {
  ensureDir();
  const p = histPath(userId);
  if (!existsSync(p)) return [];
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function weekLabel() {
  const d = new Date();
  const oneJan   = new Date(d.getFullYear(), 0, 1);
  const week      = Math.ceil(((d - oneJan) / 86400000 + oneJan.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
}

/**
 * Append (or overwrite same-week) snapshot.
 * @param {string} userId
 * @param {Array<{name,weeklySpent,weeklyBudget}>} categories
 */
export function appendBudgetSnapshot(userId = "demo", categories) {
  const history  = loadHistory(userId);
  const label    = weekLabel();
  const snapshot = {
    timestamp:  new Date().toISOString(),
    weekLabel:  label,
    categories: Object.fromEntries(
      categories.map(c => [c.name, { spent: c.weeklySpent ?? 0, budget: c.weeklyBudget ?? 0 }])
    ),
  };

  const idx = history.findIndex(h => h.weekLabel === label);
  if (idx >= 0) history[idx] = snapshot;
  else          history.push(snapshot);

  if (history.length > MAX_SNAPS) history.splice(0, history.length - MAX_SNAPS);
  writeFileSync(histPath(userId), JSON.stringify(history, null, 2));
  return history;
}

export function getBudgetHistory(userId = "demo") { return loadHistory(userId); }

/**
 * Returns per-category trend comparing last two snapshots.
 * @returns {{ [category]: { current, previous, delta, deltaPct, direction } }}
 */
export function computeTrends(history) {
  if (history.length < 2) return {};
  const cur  = history[history.length - 1].categories;
  const prev = history[history.length - 2].categories;
  const trends = {};
  for (const [cat, c] of Object.entries(cur)) {
    const p = prev[cat];
    if (!p || p.spent === 0) {
      trends[cat] = { current: c.spent, previous: 0, delta: c.spent, deltaPct: null, direction: "new" };
    } else {
      const delta    = parseFloat((c.spent - p.spent).toFixed(2));
      const deltaPct = Math.round((delta / p.spent) * 100);
      trends[cat] = { current: c.spent, previous: p.spent, delta, deltaPct, direction: delta > 0 ? "up" : delta < 0 ? "down" : "flat" };
    }
  }
  return trends;
}
