export const TRANSACTIONS = [
  { id: 1,  vendor: "Whole Foods",      amount: -54.32, category: "Food",          date: "May 12", suspicious: false },
  { id: 2,  vendor: "Spotify",          amount: -9.99,  category: "Subscriptions", date: "May 11", suspicious: false },
  { id: 3,  vendor: "Uber Eats",        amount: -23.45, category: "Food",          date: "May 11", suspicious: false },
  { id: 4,  vendor: "Venmo · Jake",     amount: 120.00, category: "Income",        date: "May 10", suspicious: false },
  { id: 5,  vendor: "Hulu",             amount: -17.99, category: "Subscriptions", date: "May 10", suspicious: false },
  { id: 6,  vendor: "Amazon",           amount: -34.99, category: "Shopping",      date: "May 9",  suspicious: false },
  { id: 7,  vendor: "XFER-9921 LLC",    amount: -47.00, category: "Unknown",       date: "May 9",  suspicious: true  },
  { id: 8,  vendor: "Starbucks",        amount: -6.75,  category: "Food",          date: "May 8",  suspicious: false },
  { id: 9,  vendor: "Netflix",          amount: -15.49, category: "Subscriptions", date: "May 8",  suspicious: false },
  { id: 10, vendor: "Campus Bookstore", amount: -89.00, category: "Education",     date: "May 7",  suspicious: false },
  { id: 11, vendor: "Adobe CC",         amount: -54.99, category: "Subscriptions", date: "May 6",  suspicious: false },
  { id: 12, vendor: "Duolingo Plus",    amount: -6.99,  category: "Subscriptions", date: "May 5",  suspicious: false },
  { id: 13, vendor: "Venmo · Mom",      amount: 200.00, category: "Income",        date: "May 5",  suspicious: false },
  { id: 14, vendor: "Shell Gas",        amount: -41.20, category: "Transport",     date: "May 4",  suspicious: false },
  { id: 15, vendor: "Discord Nitro",    amount: -9.99,  category: "Subscriptions", date: "May 3",  suspicious: false },
];

export const BUDGET_CATEGORIES = [
  { name: "Food",          spent: 84.52,  budget: 300, over: false },
  { name: "Subscriptions", spent: 114.44, budget: 80,  over: true  },
  { name: "Shopping",      spent: 34.99,  budget: 100, over: false },
  { name: "Transport",     spent: 41.20,  budget: 120, over: false },
  { name: "Education",     spent: 89.00,  budget: 150, over: false },
];

export const AGENT_LOG = [
  { id: 1, agent: "Budget",        msg: "Generated budget from your $500 savings goal",      time: "just now", icon: "◈" },
  { id: 2, agent: "Bills",         msg: "Detected 5 recurring subscriptions — $114.44/mo",   time: "2m ago",   icon: "↻" },
  { id: 3, agent: "Scam Shield",   msg: "Flagged XFER-9921 LLC as suspicious ($47.00)",      time: "5m ago",   icon: "⬡" },
  { id: 4, agent: "Invest",        msg: "Calculated $67 surplus → micro-invest opportunity", time: "8m ago",   icon: "↗" },
  { id: 5, agent: "Accountability","msg": "Subscriptions 43% over budget — nudge sent",      time: "12m ago",  icon: "✦" },
];

export const STATS = {
  income:      1200,
  spent:       390,
  spentOf:     960,
  saved:       243,
  savedTarget: 500,
  surplus:     67,
};