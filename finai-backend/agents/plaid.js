const PLAID_URLS = {
  sandbox: "https://sandbox.plaid.com",
  production: "https://production.plaid.com",
};

const ENV = process.env.PLAID_ENV ?? "sandbox";
const BASE_URL = PLAID_URLS[ENV];

function plaidHeaders() {
  return {
    "Content-Type": "application/json",
    "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
    "PLAID-SECRET": process.env.PLAID_SECRET,
  };
}

async function plaidPost(path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: plaidHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (data.error_code) throw new Error(`Plaid ${path}: ${data.error_message}`);
  return data;
}

export async function createLinkToken(userId) {
  const data = await plaidPost("/link/token/create", {
    user: { client_user_id: String(userId) },
    client_name: "FinAI",
    products: ["transactions"],
    country_codes: ["US"],
    language: "en",
  });
  return data.link_token;
}

export async function exchangePublicToken(publicToken) {
  const data = await plaidPost("/item/public_token/exchange", {
    public_token: publicToken,
  });
  return data.access_token;
}

export async function getTransactions(accessToken, daysBack = 30) {
  const endDate = new Date().toISOString().split("T")[0];
  const startDate = new Date(Date.now() - daysBack * 86400000).toISOString().split("T")[0];
  const data = await plaidPost("/transactions/get", {
    access_token: accessToken,
    start_date: startDate,
    end_date: endDate,
    options: { count: 100, offset: 0 },
  });
  return data.transactions.map((t, i) => ({
    id: i + 1,
    vendor: t.merchant_name ?? t.name,
    amount: t.amount > 0 ? -t.amount : Math.abs(t.amount),
    category: mapCategory(t.personal_finance_category?.primary ?? t.category?.[0]),
    date: new Date(t.date + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    suspicious: false,
  }));
}

export async function getBalances(accessToken) {
  const data = await plaidPost("/accounts/balance/get", { access_token: accessToken });
  return data.accounts.map(a => ({
    name: a.name,
    type: a.type,
    balance: a.balances.current,
    available: a.balances.available,
  }));
}

function mapCategory(raw) {
  if (!raw) return "Other";
  const c = raw.toLowerCase();
  if (c.includes("food") || c.includes("restaurant") || c.includes("grocer")) return "Food";
  if (c.includes("transport") || c.includes("travel") || c.includes("gas") || c.includes("taxi")) return "Transport";
  if (c.includes("subscription") || c.includes("streaming") || c.includes("software")) return "Subscriptions";
  if (c.includes("shop") || c.includes("retail") || c.includes("merchandise")) return "Shopping";
  if (c.includes("education") || c.includes("tuition") || c.includes("school")) return "Education";
  if (c.includes("income") || c.includes("payroll") || c.includes("transfer_in")) return "Income";
  return "Other";
}
