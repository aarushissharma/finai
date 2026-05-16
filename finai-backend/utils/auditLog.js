import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR  = join(__dirname, "..", "data");
const LOG_FILE  = join(DATA_DIR, "audit-log.json");

function ensureDir() {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
}

function loadFromFile() {
  ensureDir();
  if (!existsSync(LOG_FILE)) return [];
  try {
    const parsed = JSON.parse(readFileSync(LOG_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeToFile(log) {
  try {
    writeFileSync(LOG_FILE, JSON.stringify(log, null, 2));
  } catch (err) {
    console.error("[auditLog] write error:", err.message);
  }
}

// Load persisted log on module init — survives restarts
const _log = loadFromFile();
let _id = _log.length ? _log[_log.length - 1].id + 1 : 1;

export function logAction({ agent = "fin", thought = "", tool = "", action = "", status = "ok", result = null } = {}) {
  const entry = {
    id: _id++,
    time: new Date().toISOString(),
    agent,
    thought,
    tool,
    action,
    status,
    result,
  };
  _log.push(entry);
  if (_log.length > 500) _log.shift();   // rolling cap at 500
  writeToFile(_log);
  return entry;
}

export function getAuditLog() {
  return [..._log];
}

export function clearAuditLog() {
  _log.length = 0;
  _id = 1;
  writeToFile(_log);
}
