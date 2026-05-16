
/**
 * ALPACA AGENT — Real Paper Trading
 * Executes actual orders via Alpaca's paper trading API
 */

const BASE_URL = process.env.ALPACA_PAPER === "false"
  ? "https://api.alpaca.markets"
  : "https://paper-api.alpaca.markets";

function headers() {
  return {
    "Content-Type":        "application/json",
    "APCA-API-KEY-ID":     process.env.ALPACA_KEY_ID,
    "APCA-API-SECRET-KEY": process.env.ALPACA_SECRET_KEY,
  };
}

async function alpacaRequest(method, path, body) {
  const res  = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Alpaca ${path}: ${JSON.stringify(data)}`);
  return data;
}

export async function executeTrade(amount, symbol = "SPY") {
  // Alpaca uses "BTCUSD" not "BTC/USD"
  const cleanSymbol = symbol.replace("/", "");

  const order = await alpacaRequest("POST", "/v2/orders", {
    symbol:        cleanSymbol,
    notional:      String(parseFloat(amount.toFixed(2))),
    side:          "buy",
    type:          "market",
    time_in_force: "day",
  });

  return {
    ok:          true,
    orderId:     order.id,
    symbol:      order.symbol,
    amount:      parseFloat(amount.toFixed(2)),
    status:      order.status,
    filledAt:    order.filled_at          ?? null,
    filledPrice: order.filled_avg_price   ? parseFloat(order.filled_avg_price) : null,
    paper:       process.env.ALPACA_PAPER !== "false",
  };
}

export async function getOrderStatus(orderId) {
  const o = await alpacaRequest("GET", `/v2/orders/${orderId}`);
  return {
    orderId:     o.id,
    symbol:      o.symbol,
    status:      o.status,
    filledAt:    o.filled_at,
    filledPrice: o.filled_avg_price ? parseFloat(o.filled_avg_price) : null,
    filledQty:   o.filled_qty       ? parseFloat(o.filled_qty)       : null,
  };
}

export async function getPortfolio() {
  const [positions, account] = await Promise.all([
    alpacaRequest("GET", "/v2/positions"),
    alpacaRequest("GET", "/v2/account"),
  ]);
  return {
    buyingPower:    parseFloat(account.buying_power),
    portfolioValue: parseFloat(account.portfolio_value),
    positions: positions.map(p => ({
      symbol:      p.symbol,
      qty:         parseFloat(p.qty),
      value:       parseFloat(p.market_value),
      gainLoss:    parseFloat(p.unrealized_pl),
      gainLossPct: parseFloat(p.unrealized_plpc) * 100,
    })),
  };
}