import { request, symbols } from "./market.js";

const barMs = 300000;
const cache = new Map();

async function loadWeek(symbol) {
  const { serverTime } = await request("time");
  const end = Math.floor(serverTime / barMs) * barMs;
  const key = symbol + ":" + end;
  if (cache.has(key)) return cache.get(key);
  const start = end - 7 * 86400000;
  const bars = [];
  let cursor = start;
  while (cursor < end) {
    const batch = await request("klines", {
      symbol: symbol + "USDT",
      interval: "5m",
      startTime: cursor,
      endTime: end - 1,
      limit: 1000,
    });
    if (!batch.length) break;
    for (const k of batch)
      bars.push({ time: +k[0], open: +k[1], close: +k[4], volume: +k[7] });
    cursor = +batch.at(-1)[0] + barMs;
  }
  if (
    bars.length !== 2016 ||
    bars.some(
      (b, i) =>
        b.time !== start + i * barMs ||
        !(b.open > 0 && b.close > 0 && b.volume >= 0),
    )
  )
    throw Error(
      "The exchange returned incomplete history. Try again after the next candle.",
    );
  if (cache.size > 15) cache.clear();
  cache.set(key, bars);
  return bars;
}

export function backtest(
  bars,
  { direction, move, volume, hold, fee, slippage },
) {
  const trades = [];
  let equity = 1,
    peak = 1,
    drawdown = 0;
  const feeRate = fee / 100,
    slip = slippage / 100;
  for (let i = 6; i + hold < bars.length; i++) {
    const change = (bars[i].close / bars[i - 1].close - 1) * 100;
    const baseline =
      bars.slice(i - 6, i).reduce((sum, b) => sum + b.volume, 0) / 6;
    if (
      !baseline ||
      (direction === "Rise" ? change : -change) < move ||
      bars[i].volume / baseline < volume
    )
      continue;
    const entry = bars[i + 1].open * (1 + slip);
    const exit = bars[i + hold].close * (1 - slip);
    const ratio = (exit * (1 - feeRate)) / (entry * (1 + feeRate));
    equity *= ratio;
    peak = Math.max(peak, equity);
    drawdown = Math.max(drawdown, 1 - equity / peak);
    trades.push({
      time: bars[i + 1].time,
      entry,
      exit,
      net: 100 * (ratio - 1),
      equity,
    });
    i += hold - 1;
  }
  const passiveEntry = bars[0].open * (1 + slip) * (1 + feeRate);
  const passiveExit = bars.at(-1).close * (1 - slip) * (1 - feeRate);
  return {
    trades,
    drawdown: drawdown * 100,
    buyHold: 100 * (passiveExit / passiveEntry - 1),
  };
}

export function positionSize({ capital, budget, entry, stop, target, fee }) {
  if (
    ![capital, budget, entry, stop, target, fee].every(Number.isFinite) ||
    !(
      capital > 0 &&
      budget > 0 &&
      budget <= 100 &&
      stop > 0 &&
      stop < entry &&
      entry < target &&
      fee >= 0 &&
      fee < 100
    )
  )
    return null;
  const unitCost = entry * (1 + fee / 100);
  const unitLoss = unitCost - stop * (1 - fee / 100);
  const unitGain = target * (1 - fee / 100) - unitCost;
  const quantity = Math.min(
    capital / unitCost,
    (capital * budget) / 100 / unitLoss,
  );
  return {
    quantity,
    cost: quantity * unitCost,
    risk: quantity * unitLoss,
    reward: quantity * unitGain,
    multiple: unitGain / unitLoss,
  };
}

const number = (name, label, value, min, max) =>
  `<label>${label}<input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="any" required></label>`;
const select = (name, label, options) =>
  `<label>${label}<select name="${name}">${options.map((x) => "<option>" + x + "</option>").join("")}</select></label>`;
const stat = (label, value) =>
  `<div><small>${label}</small><strong>${value}</strong></div>`;
const format = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 5 });
const percent = (n) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
export function researchPage() {
  return `<section class="panel research"><div class="heading"><h2>Signal backtest</h2><span class="tag">7 days · Binance spot</span></div>
 <p class="muted">Buy after a five-minute rise or dip on unusual volume. Test how long-only entries performed under your fee and slippage assumptions.</p>
 <form class="rowform research-fields" id="backtest">
 ${select("symbol", "Pair", symbols)}${select("direction", "Trigger", ["Rise", "Fall"])}${number("move", "Price move ≥ (%)", 0.15, 0.001, 100)}${number("volume", "Relative volume ≥ (×)", 1.5, 0, 1000)}${select("hold", "Hold (minutes)", [15, 30, 60])}${number("fee", "Fee per side (%)", 0.1, 0, 5)}${number("slippage", "Slippage per side (%)", 0.02, 0, 5)}
 <button class="primary">Run backtest</button></form><div id="testresult" aria-live="polite"></div><details><summary>How trades are simulated</summary><p>Each completed five-minute candle is compared with the preceding close and the mean volume of the previous six candles. A match enters at the next open and exits at the selected holding period’s close. One position is open at a time. The balance compounds across trades. Drawdown uses closed trades only.</p></details></section>
 <section class="panel research"><h2>Spot position planner</h2><p class="muted">Size a hypothetical long position using your cash limit and planned loss at the stop. Entry, stop, and target are assumed fill prices in USDT.</p>
 <form class="rowform research-fields" id="planner">${select("symbol", "Pair", symbols)}${number("capital", "Cash (USDT)", 1000, 0.01, 1e12)}${number("budget", "Risk budget (%)", 1, 0.01, 100)}${number("entry", "Entry price", "", 0.00000001, 1e12)}${number("stop", "Stop fill", "", 0.00000001, 1e12)}${number("target", "Target fill", "", 0.00000001, 1e12)}${number("fee", "Fee per side (%)", 0.1, 0, 5)}<button type="button" id="usequote">Use latest quote</button></form><p id="entrysource" class="muted"></p><div id="planresult" aria-live="polite"></div></section>`;
}
function showTest(output, bars, result, symbol) {
  const trades = result.trades,
    date = (t) => new Date(t).toLocaleString();
  const span = `${symbol}/USDT · ${date(bars[0].time)} – ${date(bars.at(-1).time + barMs)} · 2,016 closed candles`;
  if (!trades.length) {
    output.textContent = span + ". No completed trades met these settings.";
    return;
  }
  const average = trades.reduce((n, t) => n + t.net, 0) / trades.length;
  const balances = [1, ...trades.map((t) => t.equity)];
  const low = Math.min(...balances),
    range = Math.max(...balances) - low || 1;
  const points = balances
    .map((v, i) =>
      [
        4 + (592 * i) / (balances.length - 1),
        76 - (72 * (v - low)) / range,
      ].join(","),
    )
    .join(" ");
  output.innerHTML = `<p class="muted">${span}</p><div class="readouts">${stat("Completed trades", trades.length)}${stat("Net win rate", ((100 * trades.filter((t) => t.net > 0).length) / trades.length).toFixed(1) + "%")}${stat("Mean net return", percent(average))}${stat("Compound return", percent((trades.at(-1).equity - 1) * 100))}${stat("Closed-trade drawdown", result.drawdown.toFixed(2) + "%")}</div>
 <figure class="balance-chart"><figcaption>Simulated equity by closed trade · 100 USDT → ${(100 * trades.at(-1).equity).toFixed(2)} USDT</figcaption><svg viewBox="0 0 600 80" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="#396f54" stroke-width="2" vector-effect="non-scaling-stroke" points="${points}"/></svg><small>Buying at the start and holding for seven days returned ${percent(result.buyHold)} with the same trading costs.</small></figure>
 <details><summary>Review simulated fills (${trades.length})</summary><div class="scroll fills"><table><thead><tr><th>ENTRY TIME</th><th>BUY FILL</th><th>SELL FILL</th><th>NET RETURN</th></tr></thead><tbody>${[
   ...trades,
 ]
   .reverse()
   .map(
     (t) =>
       `<tr><td>${date(t.time)}</td><td>${format(t.entry)}</td><td>${format(t.exit)}</td><td>${percent(t.net)}</td></tr>`,
   )
   .join("")}</tbody></table></div></details>`;
}
export function wireResearch(quotes) {
  const form = document.querySelector("#backtest"),
    output = document.querySelector("#testresult");
  let run = 0;
  form.oninput = () => {
    run++;
    output.textContent = "Run again to apply these settings.";
    form.querySelector("button").disabled = false;
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const id = ++run;
    const f = Object.fromEntries(new FormData(form));
    form.querySelector("button").disabled = true;
    output.textContent = "Loading seven days of completed Binance candles…";
    try {
      const bars = await loadWeek(f.symbol);
      if (id === run)
        showTest(
          output,
          bars,
          backtest(bars, {
            ...f,
            move: +f.move,
            volume: +f.volume,
            hold: +f.hold / 5,
            fee: +f.fee,
            slippage: +f.slippage,
          }),
          f.symbol,
        );
    } catch {
      if (id === run)
        output.textContent =
          "Could not verify a complete seven-day window from Binance. Please retry.";
    } finally {
      if (id === run) form.querySelector("button").disabled = false;
    }
  };
  const plan = document.querySelector("#planner"),
    result = document.querySelector("#planresult");
  function calculate() {
    const vals = Object.fromEntries(new FormData(plan));
    const r = positionSize(
      Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v)])),
    );
    if (!r || !plan.checkValidity()) {
      result.textContent =
        "Enter a positive stop below entry and a target above entry.";
      return;
    }
    result.innerHTML =
      '<div class="readouts">' +
      stat("Size (" + vals.symbol + ")", format(r.quantity)) +
      stat("Cash required", format(r.cost) + " USDT") +
      stat("Loss at stop", format(r.risk) + " USDT") +
      stat("Profit at target", format(r.reward) + " USDT") +
      stat("Reward / risk", r.multiple.toFixed(2) + "×") +
      '</div><p class="muted">Includes both fees. Gaps or slippage can increase the actual loss.</p>';
  }
  function fill(reset) {
    const q = quotes[plan.elements.symbol.value];
    document.querySelector("#entrysource").textContent =
      "Entry from " +
      (q.source || "saved snapshot") +
      " · " +
      new Date(q.time).toLocaleString() +
      (reset ? " · Example stop and target are editable." : "");
    plan.elements.entry.value = q.price;
    if (reset) {
      plan.elements.stop.value = +(q.price * 0.98).toPrecision(7);
      plan.elements.target.value = +(q.price * 1.04).toPrecision(7);
    }
    calculate();
  }
  plan.oninput = (e) => {
    if (e.target.name === "entry")
      document.querySelector("#entrysource").textContent =
        "Manually entered price.";
    calculate();
  };
  plan.onsubmit = (e) => e.preventDefault();
  plan.elements.symbol.onchange = () => fill(true);
  document.querySelector("#usequote").onclick = () => fill(false);
  fill(true);
}
