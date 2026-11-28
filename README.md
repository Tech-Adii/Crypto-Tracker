# Coinfolio • Crypto Tracker

A responsive Binance spot-market dashboard with an original 3D coin illustration, market radar, chart replay, and a local paper-trade journal.

## Run locally

Serve the repository root with `python -m http.server 8000` and open `http://localhost:8000`. The app uses browser-native JavaScript modules and has no build dependencies. On Vercel, select the Other preset and serve the repository root.

## Market desk

- Follow ten USDT pairs with Binance's public ticker stream. REST refreshes quotes and one-minute candles every minute while the page is visible. A dated historical snapshot boots the interface when Binance is unavailable.
- Explore five-minute moves from the most recent hour of loaded candles. The radar ranks each pair's strongest move by absolute percentage change multiplied by the square root of its relative quote volume.
- Replay a chart, compare it with BTC, and save a simulated 100 USDT buy. Historical matching uses earlier windows of the same direction and comparable price and volume change. Its 15-minute outcomes end before the selected candle.
- Inspect each pair’s quote source and exchange age. Prices follow Binance’s tick precision when its exchange metadata is available. Visible quotes refresh twice per second.
- Preview buys in USDT or sells in base units against up to 100 live price levels. The estimate includes a configurable fee, price impact, and total cost or net proceeds. Liquidity replay retains the most recent 120 ten-second samples per open asset session.
- In Research, test long-only signals on seven days of completed five-minute candles. Review every simulated fill, net returns, closed-trade drawdown, and the buy-and-hold comparison. The position planner sizes a hypothetical spot trade against both cash and risk limits using assumed stop and target fills.
- Build conditional alerts with form fields or supported phrases such as “SOL rises 2% in 5 minutes and volume triples.” Review the parsed rule before adding it. Alerts run in the open, visible tab.
- Watchlists, alerts, workspace preferences and journal entries are saved in this browser. Paper buys use the selected candle close and exclude fees.

Market data comes from the [Binance public market-data endpoints](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md). No exchange credentials are required.
