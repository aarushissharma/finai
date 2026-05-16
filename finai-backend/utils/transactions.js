import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR  = join(__dirname, "..", "data");

function ensureDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

function txnPath(userId) {
  return join(DATA_DIR, `transactions_${userId}.json`);
}

export function saveTransactions(userId = "demo", transactions) {
  ensureDir();
  writeFileSync(txnPath(userId), JSON.stringify(transactions, null, 2));
}

export function loadTransactions(userId = "demo") {
  const p = txnPath(userId);
  if (!existsSync(p)) return null;
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

export function clearTransactions(userId = "demo") {
  const p = txnPath(userId);
  if (existsSync(p)) {
    try { unlinkSync(p); } catch {}
  }
}
