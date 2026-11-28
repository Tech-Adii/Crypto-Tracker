import { assets, request, similar, estimate, measure } from "./market.js";
import { $, state, coin, fmt, pct, time, save, notify } from "./app.js";
let symbol,
  rows,
  index,
  playing,
  compare,
  depthTimer,
  depthExpiry,
  book = null,
  generation = 0;
const depthArchive = new Map();
const dialog = () => $("#detail");
function stop() {
  clearInterval(playing);
  playing = null;
}
function draw() {
  const start = Math.max(0, index - 119),
    visible = rows.slice(start, index + 1),
    first = visible[0][1];
  const btc = new Map(state.candles.BTC.map((c) => [c[0], c[1]]));
  const base = btc.get(visible[0][0]);
  const main = visible.map((c) => (c[1] / first - 1) * 100);
  const other =
    compare && base
      ? visible.map((c) =>
          btc.has(c[0]) ? (btc.get(c[0]) / base - 1) * 100 : null,
        )
      : [];
  const values = [...main, ...other.filter((v) => v !== null)],
    min = Math.min(...values),
    max = Math.max(...values);
  function line(data, color) {
    const pts = data
      .map((v, i) =>
        v === null
          ? null
          : [
              3 + (594 * i) / Math.max(1, data.length - 1),
              172 - (160 * (v - min)) / (max - min || 1),
            ].join(","),
      )
      .filter(Boolean)
      .join(" ");
    return (
      '<polyline points="' +
      pts +
      '" fill="none" stroke="' +
      color +
      '" stroke-width="2.5" vector-effect="non-scaling-stroke"/>'
    );
  }
  $("#plot").innerHTML = line(other, "#b68c4f") + line(main, "#396f54");
  $("#value").textContent = "$" + fmt(rows[index][1]);
  $("#timestamp").textContent =
    "Candle closed " + new Date(rows[index][0] + 60000).toLocaleString();
  $("#bounds").textContent =
    time(visible[0][0]) +
    " — " +
    time(rows[index][0]) +
    "   ·   Range " +
    pct(min) +
    " to " +
    pct(max);
  $("#slider").value = index;
  $("#play").textContent = playing ? "Pause" : "▶ Play";
  const matches = similar(rows, index).sort((a, b) => a - b);
  $("#similar").textContent = matches.length
    ? matches.length +
      " earlier matches in this session · 15-minute returns from " +
      pct(matches[0]) +
      " to " +
      pct(matches.at(-1)) +
      " · " +
      matches.filter((v) => v > 0).length +
      " ended higher."
    : "No comparable completed 15-minute outcomes in the loaded session.";
}
async function loadBook(id, s) {
  try {
    const data = await request("depth", { symbol: s + "USDT", limit: 100 });
    if (id !== generation || !dialog().open) return;
    if (!data.asks.length || !data.bids.length) throw Error("Empty book");
    book = { asks: data.asks, bids: data.bids, received: Date.now() };
    clearTimeout(depthExpiry);
    depthExpiry=setTimeout(()=>{if(id===generation){book=null;cost();$("#booktime").textContent="Last order book expired. Waiting for a fresh sample."}},15000);
    const bestAsk = +book.asks[0][0],
      bestBid = +data.bids[0][0];
    const samples = depthArchive.get(s) || [];
    samples.push({
      t: Date.now(),
      spread: (200 * (bestAsk - bestBid)) / (bestAsk + bestBid),
      qty: book.asks.slice(0, 10).reduce((n, [p, q]) => n + p * q, 0),
    });
    depthArchive.set(s, samples.slice(-120));
    $("#booktime").textContent =
      "Received " +
      new Date(book.received).toLocaleTimeString() +
      " · Bid " +
      bestBid.toLocaleString("en-US", { maximumFractionDigits: 8 }) +
      " / Ask " +
      bestAsk.toLocaleString("en-US", { maximumFractionDigits: 8 });
    cost();
    depthView();
  } catch {
    if (id === generation) {
      book = null;
      cost();
      $("#booktime").textContent = "Live order book unavailable";
    }
  }
}
function cost() {
  const out = $("#cost"),
    n = Number($("#size").value),
    fee = Number($("#costfee").value);
  if (!book || Date.now() - book.received > 15000) {
    out.textContent = "A fresh order book is required to estimate a fill.";
    return;
  }
  if (
    n <= 0 ||
    !Number.isFinite(n) ||
    $("#costfee").value === "" ||
    fee < 0 ||
    fee > 5
  ) {
    out.textContent = "Enter a positive size and a fee between 0% and 5%.";
    return;
  }
  const sell = $("#side").value === "Sell";
  let fill, gross;
  if (sell) {
    let left = n;
    gross = 0;
    for (const [price, size] of book.bids) {
      const qty = Math.min(left, +size);
      gross += qty * price;
      left -= qty;
      if (left <= 0) break;
    }
    if (left === 0) fill = gross / n;
  } else {
    fill = estimate(book.asks, n);
    gross = n;
  }
  if (!fill) {
    out.textContent = "Size exceeds the displayed depth.";
    return;
  }
  const top = +(sell ? book.bids : book.asks)[0][0];
  const impact = Math.abs(fill / top - 1) * 100;
  const cost = (gross * fee) / 100;
  out.textContent =
    "Estimated average fill " +
    fill.toLocaleString("en-US", { maximumFractionDigits: 8 }) +
    " USDT · Impact " +
    impact.toFixed(4) +
    "% · Fee " +
    fmt(cost) +
    " USDT · " +
    (sell ? "Net proceeds " : "Total cost ") +
    fmt(gross + (sell ? -cost : cost)) +
    " USDT.";
}
function depthView() {
  const a = depthArchive.get(symbol) || [];
  const picker = $("#depthstep"),
    old = +picker.max,
    follow = +picker.value >= old;
  picker.max = Math.max(0, a.length - 1);
  if (follow) picker.value = picker.max;
  const v = a[+picker.value];
  $("#depthread").textContent = v
    ? time(v.t) +
      " · Spread " +
      v.spread.toFixed(4) +
      "% · First 10 asks: " +
      fmt(v.qty) +
      " USDT."
    : "Recording begins with the first live book sample.";
}
export function openDesk(s, eventTime) {
  symbol = s;
  rows = state.candles[s].map((r) => [...r]);
  index = eventTime
    ? rows.findIndex((c) => c[0] === eventTime)
    : rows.length - 1;
  if (index < 0) index = rows.length - 1;
  compare = false;
  stop();
  book = null;
  generation++;
  const id = generation;
  $("#workspace").innerHTML =
    '<div class="asset">' +
    coin(s) +
    "<div><h2>" +
    assets[s][0] +
    "</h2><small>" +
    s +
    ' / USDT</small></div></div><div class="heading study"><h2 id="value"></h2><small id="timestamp"></small></div><svg class="chart" id="plot" viewBox="0 0 600 180" preserveAspectRatio="none" aria-label="Historical price change chart" role="img"></svg><div id="bounds" class="bounds"></div><div class="workspace-tools"><button id="play">▶ Play</button><input id="slider" type="range" min="0" max="' +
    (rows.length - 1) +
    '" aria-label="Replay candle"><button id="paper">Paper buy · 100 USDT</button></div>' +
    (s !== "BTC"
      ? '<label><input id="compare" type="checkbox"> Compare BTC performance <small>(gold line)</small></label>'
      : "") +
    '<section class="study"><h3>Similar moves</h3><p id="similar"></p></section><section class="study"><h3>Live trade cost</h3><p id="booktime">Fetching order book…</p><div class="rowform"><label>Side<select id="side"><option>Buy</option><option>Sell</option></select></label><label id="amountlabel"><span>Buy amount (USDT)</span><input id="size" type="number" step="any" min="0" value="1000"></label><label>Fee (%)<input id="costfee" type="number" min="0" max="5" step=".01" value=".10"></label></div><p id="cost"></p></section><section class="study"><h3>Liquidity replay</h3><p>Scrub through book samples captured every 10 seconds while this asset is open.</p><input type="range" min="0" max="0" value="0" id="depthstep" aria-label="Recorded order book sample"><p id="depthread"></p></section>';
  dialog().showModal();
  dialog().scrollTop = 0;
  draw();
  cost();
  depthView();
  $("#slider").oninput = (e) => {
    stop();
    index = +e.target.value;
    draw();
  };
  $("#play").onclick = () => {
    if (playing) stop();
    else {
      if (index === rows.length - 1) index = Math.max(0, index - 60);
      playing = setInterval(() => {
        index++;
        if (index >= rows.length - 1) {
          index = rows.length - 1;
          stop();
        }
        draw();
      }, 350);
    }
    draw();
  };
  if ($("#compare"))
    $("#compare").onchange = (e) => {
      compare = e.target.checked;
      draw();
    };
  $("#paper").onclick = () => {
    const m = measure(rows, index);
    state.journal.unshift({
      symbol: s,
      price: rows[index][1],
      time: rows[index][0] + 60000,
      setup: m
        ? "5m " + pct(m.change) + " · " + m.volume.toFixed(1) + "× volume"
        : "",
    });
    save("journal", state.journal);
    $("#paper").textContent = "✓ Paper buy recorded";
    setTimeout(() => {
      if (id === generation) $("#paper").textContent = "Paper buy · 100 USDT";
    }, 1200);
  };
  $("#size").oninput = cost;
  $("#costfee").oninput = cost;
  $("#side").onchange = () => {
    const sell = $("#side").value === "Sell";
    $("#amountlabel span").textContent = sell
      ? "Sell quantity (" + s + ")"
      : "Buy amount (USDT)";
    $("#size").value = sell
      ? +(1000 / state.quotes[s].price).toPrecision(5)
      : 1000;
    cost();
  };
  $("#depthstep").oninput = depthView;
  $(".close").onclick = () => dialog().close();
  dialog().onclose = () => {
    stop();
    clearInterval(depthTimer);
    clearTimeout(depthExpiry);
    generation++;
  };
  loadBook(id, s);
  depthTimer = setInterval(() => loadBook(id, s), 10000);
}
