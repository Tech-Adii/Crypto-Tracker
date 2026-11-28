export const assets = {
  BTC: ["Bitcoin", "₿", "#cb913b"],
  ETH: ["Ethereum", "♦", "#85879b"],
  SOL: ["Solana", "≋", "#598276"],
  BNB: ["BNB", "◇", "#b69b40"],
  XRP: ["XRP", "×", "#64747b"],
  DOGE: ["Dogecoin", "Ð", "#ab9557"],
  ADA: ["Cardano", "✣", "#5c81a5"],
  LINK: ["Chainlink", "⬡", "#557ab0"],
  AVAX: ["Avalanche", "▲", "#b45d4c"],
  DOT: ["Polkadot", "●", "#a66883"],
};
export const symbols = Object.keys(assets);
export async function request(path, params = {}) {
  const res = await fetch(
    "https://data-api.binance.vision/api/v3/" +
      path +
      "?" +
      new URLSearchParams(params),
    { signal: AbortSignal.timeout(20000) },
  );
  if (!res.ok) throw Error("Binance returned " + res.status);
  return res.json();
}
let offset = 0;
export async function syncClock() {
  try {
    const sent = Date.now();
    const result = await request("time");
    const end = Date.now();
    offset = result.serverTime - (sent + end) / 2;
  } catch {}
}
export const exchangeNow = () => Date.now() + offset;
export async function tickers() {
  const rows = await request("ticker/24hr", {
    symbols: JSON.stringify(symbols.map((s) => s + "USDT")),
  });
  return Object.fromEntries(
    rows.map((r) => [
      r.symbol.slice(0, -4),
      {
        price: +r.lastPrice,
        change: +r.priceChangePercent,
        volume: +r.quoteVolume,
        time: r.closeTime,
      },
    ]),
  );
}
export async function history(symbol, prior = []) {
  const last = prior.at(-1)?.[0];
  const reuse = last && exchangeNow() - last < 359 * 60000;
  const rows = await request("klines", {
    symbol: symbol + "USDT",
    interval: "1m",
    limit: 360,
    ...(reuse ? { startTime: last + 60000 } : {}),
  });
  const closed = rows
    .slice(0, -1)
    .map((r) => [r[0], +r[4], +r[7], +r[2], +r[3]]);
  const merged = (reuse ? prior.concat(closed) : closed).slice(-359);
  if (
    merged.length < 36 ||
    merged.some((row, i) => i > 0 && row[0] !== merged[i - 1][0] + 60000)
  )
    throw Error("Incomplete candle history");
  return merged;
}
export function measure(rows, i) {
  if (i < 35) return null;
  const duration = 5,
    prev = rows.slice(i - 34, i - 4),
    recent = rows.slice(i - 4, i + 1);
  const baseline = prev.reduce((a, r) => a + r[2], 0) / 6;
  const change = (rows[i][1] / rows[i - duration][1] - 1) * 100;
  const volume = baseline ? recent.reduce((a, r) => a + r[2], 0) / baseline : 0;
  return {
    change,
    volume,
    index: i,
    time: rows[i][0],
    score: Math.abs(change) * Math.sqrt(volume),
  };
}
export function radar(history) {
  return Object.entries(history)
    .flatMap(([symbol, rows]) => {
      let best = null;
      for (let i = Math.max(35, rows.length - 60); i < rows.length; i++) {
        const m = measure(rows, i);
        if (m && (!best || m.score > best.score)) best = m;
      }
      return best ? [{ ...best, symbol }] : [];
    })
    .sort((a, b) => b.score - a.score);
}
export function similar(rows, index) {
  const target = measure(rows, index);
  if (!target) return [];
  const candidates = [];
  for (let i = 35; i + 15 <= index; i++) {
    const m = measure(rows, i);
    if (
      Math.sign(m.change) !== Math.sign(target.change) ||
      Math.abs(m.change - target.change) >
        Math.max(0.1, Math.abs(target.change) * 0.5) ||
      Math.abs(m.volume - target.volume) > Math.max(0.5, target.volume * 0.4)
    )
      continue;
    candidates.push((rows[i + 15][1] / rows[i][1] - 1) * 100);
    i += 14;
  }
  return candidates;
}
export function estimate(asks, budget) {
  let remaining = budget,
    units = 0;
  for (const [price, size] of asks) {
    const value = Math.min(remaining, price * size);
    units += value / price;
    remaining -= value;
    if (remaining < 0.000001) break;
  }
  return remaining < 0.000001 && units ? budget / units : null;
}
