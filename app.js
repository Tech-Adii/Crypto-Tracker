import { researchPage, wireResearch } from "./research.js";
import {
  assets,
  symbols,
  tickers,
  history,
  radar,
  measure,
  request,
  syncClock,
  exchangeNow,
} from "./market.js";
import { openDesk } from "./desk.js";
export const $ = (s) => document.querySelector(s);
export const fmt = (n) =>
  Number(n).toLocaleString("en-US", {
    minimumFractionDigits: n >= 10 ? 2 : 3,
    maximumFractionDigits: n >= 10 ? 2 : n >= 1 ? 3 : 5,
  });
export const pct = (n) => (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
export const time = (t) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const coin = (s) =>
  '<i aria-hidden="true" class="coin" style="--metal:' +
  assets[s][2] +
  '">' +
  assets[s][1] +
  "</i>";
export const save = (k, v) =>
  localStorage.setItem("coinfolio." + k, JSON.stringify(v));
export function read(k, alt) {
  try {
    return JSON.parse(localStorage.getItem("coinfolio." + k)) ?? alt;
  } catch {
    return alt;
  }
}
export function notify(msg) {
  $("#notice").textContent = msg;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => ($("#notice").textContent = ""), 3500);
}
export const state = {
  quotes: {},
  candles: {},
  stars: read("stars", []),
  rules: read("rules", []),
  journal: read("journal", []),
  live: false,
};
let layout = read("layout", "Classic"),
  filter = "All assets",
  search = "",
  heat = read("heat", "24h change"),
  lastStream = 0;
const tickDigits = {};
function quotedPrice(s) {
  const price = state.quotes[s].price;
  return price.toLocaleString("en-US", {
    minimumFractionDigits: tickDigits[s] ?? 2,
    maximumFractionDigits: tickDigits[s] ?? 8,
  });
}
function quoteAge(s) {
  const q = state.quotes[s];
  if (!q.source) return "Snapshot";
  const age = Math.max(0, Math.floor((exchangeNow() - q.time) / 1000));
  return age > 90
    ? "Stale · " + new Date(q.time).toLocaleDateString()
    : q.source + " · " + age + "s";
}
const badge = (n) =>
  '<span class="pct ' + (n < 0 ? "neg" : "") + '">' + pct(n) + "</span>";
function spark(values) {
  if (values.length < 2) return "";
  const min = Math.min(...values),
    range = Math.max(...values) - min || 1;
  const points = values
    .map((v, i) =>
      [
        ((i * 100) / (values.length - 1)).toFixed(2),
        (28 - (25 * (v - min)) / range).toFixed(2),
      ].join(","),
    )
    .join(" ");
  const color = values.at(-1) >= values[0] ? "#588064" : "#bf7760";
  return (
    '<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,32 ' +
    points +
    ' 100,32" fill="' +
    color +
    '" opacity=".10"/><polyline points="' +
    points +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>'
  );
}
function graph(s) {
  return spark(state.candles[s].slice(-60).map((x) => x[1]));
}
function quote(s) {
  const q = state.quotes[s];
  return (
    '<button class="quote" data-open="' +
    s +
    '"><span class="asset">' +
    coin(s) +
    "<span><strong>" +
    assets[s][0] +
    '</strong><span class="sub">' +
    s +
    ' / USDT</span></span></span><strong class="price">$' +
    quotedPrice(s) +
    '</strong><span class="daymove">' +
    badge(q.change) +
    "</span>" +
    ' <span class="sub">24h</span><small class="age">' +
    quoteAge(s) +
    "</small>" +
    graph(s) +
    "</button>"
  );
}
const volume = (n) =>
  Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
function table(list) {
  const rows = list.filter((s) =>
    (s + assets[s][0]).toLowerCase().includes(search.toLowerCase()),
  );
  if (filter !== "All assets")
    rows.sort(
      (a, b) =>
        (filter === "Gainers" ? 1 : -1) *
        (state.quotes[b].change - state.quotes[a].change),
    );
  return rows.length
    ? '<table><thead><tr><th>ASSET</th><th>PRICE</th><th>24H %</th><th class="volcol">VOLUME</th><th class="sparkcol">1H TREND</th><th>★</th></tr></thead><tbody>' +
        rows
          .map((s) => {
            const q = state.quotes[s];
            return (
              '<tr><td><button class="pair" data-open="' +
              s +
              '">' +
              coin(s) +
              "<span><strong>" +
              assets[s][0] +
              "</strong><small>" +
              s +
              '</small></span></button></td><td class="lastprice"><span>$' +
              quotedPrice(s) +
              '</span><small class="age">' +
              quoteAge(s) +
              "</small>" +
              "</td><td class='daymove'>" +
              badge(q.change) +
              '</td><td class="volcol">' +
              volume(q.volume) +
              '</td><td class="sparkcol">' +
              graph(s) +
              '</td><td><button class="star" aria-label="Toggle ' +
              s +
              ' watchlist" aria-pressed="' +
              state.stars.includes(s) +
              '" data-star="' +
              s +
              '">' +
              (state.stars.includes(s) ? "★" : "☆") +
              "</button></td></tr>"
            );
          })
          .join("") +
        "</tbody></table>"
    : '<p class="empty">' +
        (list.length
          ? "No matching assets."
          : "Star an asset in Overview to add it to your watchlist.") +
        "</p>";
}
const route = () =>
  ["watchlist", "alerts", "journal", "research"].includes(
    location.hash.slice(1),
  )
    ? location.hash.slice(1)
    : "overview";
function updateTable() {
  if ($("#table"))
    $("#table").innerHTML = table(
      route() === "watchlist" ? state.stars : symbols,
    );
}
function eventList() {
  return radar(state.candles)
    .slice(0, 4)
    .map(
      (e) =>
        '<button class="radar" data-open="' +
        e.symbol +
        '" data-event="' +
        e.time +
        '"><span class="tag">' +
        (e.change >= 0 ? "↗ Upward move" : "↘ Downward move") +
        "</span><small>" +
        new Date(e.time + 60000).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }) +
        "</small><strong>" +
        assets[e.symbol][0] +
        " " +
        pct(e.change) +
        '</strong><p class="muted">5 min move · ' +
        e.volume.toFixed(1) +
        "× relative volume &nbsp; ↗</p></button>",
    )
    .join("");
}
function tiles() {
  return symbols
    .map((s) => {
      const m = measure(state.candles[s], state.candles[s].length - 1),
        v =
          heat === "24h change"
            ? state.quotes[s].change
            : heat === "BTC relative"
              ? ((1 + state.quotes[s].change / 100) /
                  (1 + state.quotes.BTC.change / 100) -
                  1) *
                100
              : m.volume;
      return (
        '<button data-open="' +
        s +
        '" class="tile" style="background:hsl(' +
        (v >= 0 ? 105 : 15) +
        " 24% " +
        (94 - Math.min(20, Math.abs(v) * 3)) +
        '%)"><strong>' +
        s +
        "</strong>" +
        (heat === "Volume multiple" ? v.toFixed(1) + "×" : pct(v)) +
        "</button>"
      );
    })
    .join("");
}
function market() {
  const overview = route() === "overview";
  return (
    (overview
      ? '<div class="cards">' +
        symbols.slice(0, 3).map(quote).join("") +
        "</div>"
      : "") +
    '<div class="grid"><section class="panel"><div class="heading"><h2>' +
    (overview ? "Market board" : "Saved assets") +
    '</h2><select id="layout" aria-label="Workspace layout">' +
    ["Classic", "Momentum", "Watch only"]
      .map(
        (x) =>
          "<option " + (x === layout ? "selected" : "") + ">" + x + "</option>",
      )
      .join("") +
    '</select></div><div class="tools"><div class="tabs">' +
    ["All assets", "Gainers", "Losers"]
      .map(
        (f) =>
          '<button data-filter="' +
          f +
          '" class="' +
          (filter === f ? "selected" : "") +
          '">' +
          f +
          "</button>",
      )
      .join("") +
    '</div><input class="search" type="search" aria-label="Search assets" placeholder="⌕  Find an asset"></div><div class="scroll" id="table"></div></section><section class="panel"><div class="heading"><h2>Market radar</h2><span class="tag">Loaded hour</span></div><p class="muted">Strongest 5-minute moves in the latest hour of candles for each pair. Times show when the signal candle closed.</p><div id="events">' +
    eventList() +
    '</div></section></div><section class="panel"><div class="heading"><h2>Market heatmap</h2><select id="metric" aria-label="Heatmap metric">' +
    ["24h change", "BTC relative", "Volume multiple"]
      .map(
        (x) =>
          "<option " + (x === heat ? "selected" : "") + ">" + x + "</option>",
      )
      .join("") +
    '</select></div><p class="muted">Select an asset to explore its chart.</p><div class="tilegrid">' +
    tiles() +
    "</div></section>"
  );
}
function alerts() {
  return (
    '<section class="panel"><h2>Conditional alerts</h2><p class="muted">Checked on closed one-minute candles while this desk is open. Volume is compared with the preceding 30 minutes.</p><form id="phrase" class="rowform"><label style="flex:1">Describe an alert<input style="width:100%" name="phrase" placeholder="SOL rises 2% in 5 minutes and volume triples" required></label><button>Fill rule</button></form><p id="parsehint" class="muted" aria-live="polite"></p><form class="rowform" id="rule"><label>Pair<select name="symbol">' +
    symbols.map((s) => "<option>" + s + "</option>").join("") +
    '</select></label><label>Five-minute move<select name="direction"><option>Rise</option><option>Fall</option></select></label><label>At least (%)<input name="move" type="number" min=".01" max="100" step=".01" value="1" required></label><label>Volume multiple<input name="vol" type="number" min="0" max="1000" step=".1" value="2" required></label><button class="primary">Add alert</button></form>' +
    state.rules
      .map(
        (r, i) =>
          '<div class="listitem"><div><b>' +
          r.symbol +
          " · " +
          r.direction +
          " " +
          r.move +
          '%</b><p class="muted">Volume ≥ ' +
          r.vol +
          "× · " +
          (r.fired
            ? "Triggered " + new Date(r.fired).toLocaleString()
            : "Monitoring") +
          '</p></div><button data-remove="' +
          i +
          '">Remove</button></div>',
      )
      .join("") +
    "</section>"
  );
}
function journal() {
  return (
    '<section class="panel"><h2>Paper trade journal</h2><p class="muted">Simulated buy entries saved from chart replay. Returns use the latest displayed quote and exclude fees.</p>' +
    (state.journal.length
      ? state.journal
          .map(
            (j) =>
              '<div class="listitem"><div><strong>' +
              j.symbol +
              ' · Paper buy</strong><p class="muted">' +
              new Date(j.time).toLocaleString() +
              (j.setup ? " · " + j.setup : "") +
              " · Entry $" +
              fmt(j.price) +
              " · 100 USDT</p></div>" +
              badge((state.quotes[j.symbol].price / j.price - 1) * 100) +
              "</div>",
          )
          .join("")
      : '<p class="empty">Open an asset and save a paper buy at a replay candle to start your journal.</p>') +
    "</section>"
  );
}
function render() {
  const r = route();
  document
    .querySelectorAll("nav a")
    .forEach((a) => a.classList.toggle("active", a.hash === "#" + r));
  $(".hero h1").innerHTML =
    {
      overview: "Market overview",
      research: "Trade research",
      watchlist: "Your watchlist",
      alerts: "Price alerts",
      journal: "Trading journal",
    }[r] + "<span>.</span>";
  $(".hero p").textContent = {
    overview: "Prices, momentum and the moves worth a closer look.",
    research: "Test a setup against market history, then size a spot position.",
    watchlist: "The markets you follow, together in one place.",
    alerts: "Keep an eye on the conditions that matter to you.",
    journal: "Review the entries from your market replays.",
  }[r];
  $("#body").innerHTML =
    r === "research"
      ? researchPage()
      : r === "alerts"
        ? alerts()
        : r === "journal"
          ? journal()
          : market();
  if (r === "research") wireResearch(state.quotes);
  document.body.dataset.layout = layout;
  if ($(".search")) $(".search").value = search;
  updateTable();
}
let receivedQuote = false;
function status() {
  const q = state.quotes.BTC;
  if (!q) return;
  const fresh =
    receivedQuote &&
    symbols.every(
      (s) =>
        state.quotes[s].source && exchangeNow() - state.quotes[s].time < 90000,
    );
  state.live = fresh;
  $("#status").classList.toggle("live", fresh);
  $("#status").textContent = fresh
    ? Date.now() - lastStream < 12000
      ? "Live stream"
      : "Binance feed"
    : receivedQuote
      ? "Partial or stale feed"
      : "Saved snapshot";
  $("#source").textContent =
    "Binance spot · Quotes " + new Date(q.time).toLocaleString() + " · USDT";
}
function refreshPrices() {
  status();
  for (const el of document.querySelectorAll(".quote,tbody .pair")) {
    const s = el.dataset.open,
      card = el.matches(".quote"),
      node = card ? el : el.closest("tr");
    const price = node.querySelector(card ? ".price" : ".lastprice span"),
      value = quotedPrice(s);
    if (price.textContent !== "$" + value) price.textContent = "$" + value;
    const age = node.querySelector(".age"),
      label = quoteAge(s);
    if (age.textContent !== label) age.textContent = label;
    const change = node.querySelector(".daymove");
    if (change.textContent !== pct(state.quotes[s].change))
      change.innerHTML = badge(state.quotes[s].change);
    if (!card)
      node.querySelector(".volcol").textContent = volume(
        state.quotes[s].volume,
      );
  }
}
function evaluate() {
  for (const r of state.rules) {
    const rows = state.candles[r.symbol],
      m = measure(rows, rows.length - 1);
    if (!m || exchangeNow() - m.time > 150000 || r.fired === m.time) continue;
    if (
      (r.direction === "Rise" ? m.change : -m.change) >= r.move &&
      m.volume >= r.vol
    ) {
      r.fired = m.time;
      notify(
        r.symbol +
          " alert · " +
          pct(m.change) +
          " · " +
          m.volume.toFixed(1) +
          "× volume",
      );
    }
  }
  save("rules", state.rules);
}
let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  const quotes = tickers()
    .then((batch) => {
      receivedQuote = true;
      for (const [s, q] of Object.entries(batch)) {
        if (q.time >= state.quotes[s].time)
          state.quotes[s] = { ...q, source: "REST" };
      }
    })
    .catch(() => {});
  const pending = [...symbols];
  async function load() {
    while (pending.length) {
      const s = pending.shift();
      try {
        state.candles[s] = await history(s, state.candles[s]);
      } catch {
        /* Keep this pair's last verified history. */
      }
    }
  }
  await Promise.all([quotes, load(), load(), load()]);
  refreshing = false;
  if ($("#table") && !$("#table").contains(document.activeElement))
    updateTable();
  if ($(".cards"))
    document.querySelectorAll(".quote").forEach((el) => {
      el.querySelector(".spark").outerHTML = graph(el.dataset.open);
    });
  refreshPrices();
  evaluate();
  if ($("#events")) $("#events").innerHTML = eventList();
  if ($(".tilegrid")) $(".tilegrid").innerHTML = tiles();
  if (route() === "journal") render();
}
function connect() {
  const ws = new WebSocket(
    "wss://data-stream.binance.vision/stream?streams=" +
      symbols.map((s) => s.toLowerCase() + "usdt@ticker").join("/"),
  );
  ws.onmessage = (e) => {
    const d = JSON.parse(e.data).data,
      s = d.s.slice(0, -4);
    if (!assets[s] || d.E < state.quotes[s].time) return;
    receivedQuote = true;
    state.quotes[s] = {
      price: +d.c,
      change: +d.P,
      volume: +d.q,
      time: d.E,
      source: "Stream",
    };
    lastStream = Date.now();
  };
  ws.onclose = () => setTimeout(connect, 10000);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.open) openDesk(d.open, +d.event || null);
  if (d.star) {
    const s = d.star;
    state.stars = state.stars.includes(s)
      ? state.stars.filter((x) => x !== s)
      : [...state.stars, s];
    save("stars", state.stars);
    updateTable();
    document.querySelector('[data-star="' + s + '"]')?.focus();
  }
  if (d.filter) {
    filter = d.filter;
    render();
  }
  if (d.remove !== undefined) {
    state.rules.splice(+d.remove, 1);
    save("rules", state.rules);
    render();
  }
});
document.addEventListener("input", (e) => {
  if (e.target.matches(".search")) {
    search = e.target.value;
    updateTable();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "layout") {
    layout = e.target.value;
    save("layout", layout);
    if (layout === "Watch only") location.hash = "watchlist";
    if (layout === "Momentum") filter = "Gainers";
    render();
  }
  if (e.target.id === "metric") {
    heat = e.target.value;
    save("heat", heat);
    $(".tilegrid").innerHTML = tiles();
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "phrase") {
    e.preventDefault();
    const phrase = e.target.elements.phrase.value.trim();
    const match = phrase.match(
      /^(?:alert me (?:when|if) )?([a-z]+)(?:\/usdt)? (rises?|gains?|falls?|drops?) (\d+(?:\.\d+)?)% (?:in|over) (?:5|five) min(?:ute)?s? and volume (?:is )?(doubles|triples|(?:above |at least )?\d+(?:\.\d+)?[x×](?: normal)?)[.!]?$/i,
    );
    if (!match || !assets[match[1].toUpperCase()]) {
      $("#parsehint").textContent =
        "Try “ETH falls 1% in five minutes and volume is 2x”, or use the fields below.";
      return;
    }
    const f = $("#rule").elements;
    f.symbol.value = match[1].toUpperCase();
    f.direction.value = /^(rise|gain)/i.test(match[2]) ? "Rise" : "Fall";
    f.move.value = match[3];
    f.vol.value = /doubles/i.test(match[4])
      ? 2
      : /triples/i.test(match[4])
        ? 3
        : match[4].match(/\d+(?:\.\d+)?/)[0];
    $("#parsehint").textContent =
      "Review the filled rule below and select Add alert.";
    return;
  }
  if (e.target.id !== "rule") return;
  e.preventDefault();
  const r = Object.fromEntries(new FormData(e.target));
  state.rules.push(r);
  save("rules", state.rules);
  render();
  notify("Alert added");
});
window.addEventListener("hashchange", () => {
  filter = "All assets";
  search = "";
  render();
});
async function boot() {
  const snapshot = await fetch("snapshot.json").then((r) => r.json());
  Object.assign(state, snapshot);
  $("#dateline").textContent =
    "MARKET DESK   /   " +
    new Date()
      .toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
      .toUpperCase();
  render();
  status();
  void syncClock();
  request("exchangeInfo", {
    symbols: JSON.stringify(symbols.map((s) => s + "USDT")),
  })
    .then((info) => {
      for (const item of info.symbols) {
        const tick = item.filters.find(
          (f) => f.filterType === "PRICE_FILTER",
        )?.tickSize;
        if (tick)
          tickDigits[item.baseAsset] = (
            tick.replace(/0+$/, "").split(".")[1] || ""
          ).length;
      }
    })
    .catch(() => {});
  connect();
  void refresh();
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 60000);
  setInterval(() => {
    if (!document.hidden) refreshPrices();
  }, 500);
}
boot().catch(() => {
  $("#status").textContent = "Feed unavailable";
  $("#body").textContent = "Market data could not load. Reload to reconnect.";
});
