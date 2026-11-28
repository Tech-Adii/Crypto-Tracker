import test from "node:test";
import assert from "node:assert/strict";
import { backtest, positionSize } from "../research.js";

test("a close signal fills at the next open, charges costs on both sides and waits for the full holding period", () => {
  const bars = Array.from({ length: 11 }, (_, i) => ({
    time: i * 300000,
    open: 100,
    close: 100,
    volume: 10,
  }));
  Object.assign(bars[6], { close: 105, volume: 25 });
  Object.assign(bars[7], { open: 110, close: 115, volume: 60 });
  bars[9].close = 112;
  const settings = {
    direction: "Rise",
    move: 1,
    volume: 2,
    hold: 3,
    fee: 0.1,
    slippage: 0.2,
  };
  assert.equal(backtest(bars.slice(0, 9), settings).trades.length, 0);
  const result = backtest(bars, settings);
  assert.equal(result.trades.length, 1);
  const [trade] = result.trades;
  assert.equal(trade.time, bars[7].time);
  const expected = (112 * 0.998 * 0.999) / (110 * 1.002 * 1.001);
  assert.ok(Math.abs(trade.equity - expected) < 1e-12);
});
test("spot planning respects both cash and round-trip loss budgets", () => {
  const inputs = {
    capital: 1000,
    budget: 1,
    entry: 100,
    stop: 95,
    target: 115,
    fee: 0.1,
  };
  const plan = positionSize(inputs);
  assert.ok(Math.abs(plan.risk - 10) < 1e-10);
  assert.ok(plan.quantity < 2);
  const cashLimited = positionSize({ ...inputs, budget: 100 });
  assert.ok(Math.abs(cashLimited.cost - 1000) < 1e-10);
  assert.equal(positionSize({ ...inputs, stop: 110 }), null);
});
