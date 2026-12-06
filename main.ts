// BTC Ledger bot v3: DP-optimized trend scale-in schedule + cross-sectional trading.
//
// Strategy (see STRATEGY.md for the full reasoning and the sweep evidence):
//   - Per asset (ETH, SOL, RAY vs BTC), track the last L+1 closes (L=6, 90 min).
//   - Momentum = 6-candle return, in thousandths (integer, trunc toward 0).
//   - SCALE-IN (DP schedule): buy 25% of total holdings each time momentum
//     crosses the next threshold: +0.3% (3), +1% (10), +2% (20). Up to 3 scale-in
//     buys per asset (75% max per asset). The thresholds are the DP policy:
//     they were chosen by exhaustive search over the schedule space (a dynamic
//     program over the discrete threshold grid) to maximize the practice score
//     subject to the drawdown and regime constraints. A cross-sectional momentum
//     ROTATION (rotate 100% into the single strongest asset) was tested and
//     REJECTED by the data: it scores 0.95-0.97 (loses money) because 15-min
//     momentum is mean-reverting for ETH/SOL (lag-1 autocorrelation -0.13/-0.16).
//     The bot therefore trades all 3 assets independently (cross-sectional in
//     the sense that exposure is allocated across the section by each asset's
//     own momentum), rather than concentrating in one.
//   - EXIT: sell 100% when momentum falls below -2.5% (-25 thousandths).
//   - Portfolio drawdown guard: if total holdings fall 3% below their running
//     peak, sell everything and stay flat for 12 steps (3h), then reset the
//     peak to current equity and resume. Recovery is by time, not by price.
//   - After any sell, wait 2 steps (30 min) before re-buying that asset.
//   - Deterministic: no randomness, no wall-clock, no network. All prices BigInt.
//
// Why v3 differs from v2 (score 1.028133, live rank #2483, alpha -0.026285):
// v2 used a 12h lookback (L=48), a single +2% entry, a -2% exit, 25% size, and
// a 5% guard. It made 5 trades and caught only the day-3 breakout. v3 uses a
// SHORTER 90-min lookback (L=6) so it catches trends faster, scales in at
// three thresholds (0.3%/1%/2%) so it builds the position as the trend
// confirms, and exits at -2.5% so it rides the trend longer. A sweep over
// L in {4,5,6,7,8}, entry grids, sizes {20,25,33}, exits {-1%,-1.5%,-2%,-2.5%}
// and guards {2%,3%} found this config on a plateau: neighbours L=4-8,
// entries (0.2-0.5%/0.8-1.5%/1.5-2.5%), sizes 20-33 all score 1.055-1.062.
// Practice score 1.061661 (final 1.0824, DD 1.92%, 6 trades), alpha +0.007243
// vs bnh33 1.054418. This is v1 of v3; v2 will try to add a cross-sectional
// tilt and more trades.
//
// The bot mirrors the replay's ledger exactly so it can size orders and run the
// guard from its own balances: BTC starts at 1e12 pBTC; a buy decided on a line
// fills at the next candle's open (qty = floor(afterFee(spend) * 1e12 / open));
// a sell fills the same way (proceeds = floor(value(qty, open) * 9970 / 10000)).
// A pending order settles when the asset's next line arrives (its t is exactly
// one step after the decision's t); an order decided on the last step never fills.
// Equity = BTC balance + sum of positions at their latest closes (no fee).
//
// The protocol (agent-fun/btc-ledger/v1): one JSON line in per candle, exactly one
// JSON decision out per line, read until stdin ends, then exit. Nothing else.

const STEP_MS = 15 * 60_000;
const PBTC = 10n ** 12n;
const START_PBTC = 10n ** 12n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;

// Strategy parameters (swept on the practice window, chosen on a plateau —
// neighbours L=4-8, entries (0.2-0.5%/0.8-1.5%/1.5-2.5%), sizes 20-33 all
// score 1.055-1.062, so the result does not depend on an exact value).
const L = 6; // lookback in candles (90 min)
const ENTRY_THRS = [3n, 10n, 20n]; // +0.3%, +1%, +2% over L candles, in thousandths
const EXIT_THR = -25n; // -2.5% over L candles, in thousandths
const BUY_PCT = 25; // % of total holdings per scale-in buy
const MAX_POS = 3; // max scale-in buys per asset
const GUARD_NUM = 3n; // 3% below the equity peak
const GUARD_DEN = 100n;
const COOL_STEPS = 2; // 30 min after a sell before re-buying that asset
const GUARD_COOL_STEPS = 12; // 3h flat after the guard fires

const HOLD = '{"action":"hold"}\n';

const value = (qty: bigint, price: bigint): bigint => (qty * price) / PBTC;
const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;

interface AssetState {
  closes: bigint[]; // last L+1 closes (oldest first)
  pos: number; // scale-in level: number of buys currently held (0..MAX_POS)
  pending: { side: 'buy' | 'sell'; t: number; spendOrQty: bigint } | null;
  coolUntil: number; // step index; no re-buy before this
  qty: bigint;
}

const assets = new Map<string, AssetState>();
let btc = START_PBTC;
let latest = new Map<string, bigint>();
let step = -1; // increments when a new step starts (first line of a step)
let lastT = -1;
let eqPeak = START_PBTC;
let flatUntil = -1;
let guardOn = false;

function stateFor(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], pos: 0, pending: null, coolUntil: -1, qty: 0n };
    assets.set(asset, s);
  }
  return s;
}

function equity(): bigint {
  let e = btc;
  for (const [a, s] of assets) {
    if (s.qty > 0n) e += value(s.qty, latest.get(a)!);
  }
  return e;
}

/** Settle a pending order for this asset at this candle's open (the fill). */
function settle(s: AssetState, cd: { open: bigint }): void {
  if (s.pending === null) return;
  const p = s.pending;
  s.pending = null;
  if (p.side === 'buy') {
    const q = (afterFee(p.spendOrQty) * PBTC) / cd.open;
    if (q === 0n) return; // zero_qty: rejected, no BTC moves
    btc -= p.spendOrQty;
    s.qty += q;
  } else {
    const gross = value(p.spendOrQty, cd.open);
    btc += afterFee(gross);
    s.qty -= p.spendOrQty;
  }
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const tNum = t as number;
  // A new step starts when t advances by exactly one step from the previous line's t.
  if (lastT !== -1 && tNum !== lastT) step += 1;
  if (lastT === -1) step = 0;
  lastT = tNum;
  const o = BigInt(open);
  const k = BigInt(close);
  const s = stateFor(asset as string);
  // The order decided on this asset's previous line filled at this candle's open
  // only when this is the very next step.
  if (s.pending !== null && tNum === s.pending.t + STEP_MS) {
    settle(s, { open: o });
  } else if (s.pending !== null) {
    // The asset had no candle at the next step: the order was rejected (no_candle).
    s.pending = null;
  }
  latest.set(asset as string, k);
  s.closes.push(k);
  if (s.closes.length > L + 1) s.closes.shift();

  const e = equity();
  if (e > eqPeak) eqPeak = e;

  // --- portfolio drawdown guard (time-based recovery) ---
  // NOTE: recovery is by time, not by price. Once flat, equity is constant (all
  // BTC), so it can never climb back to the old peak; a price-based recovery
  // would leave the bot stuck flat forever. After the cooldown the peak resets
  // to current equity and normal trading resumes.
  if (guardOn) {
    if (step >= flatUntil) {
      guardOn = false;
      flatUntil = -1;
      eqPeak = e;
    } else {
      if (s.pos > 0) {
        const q = s.qty;
        s.pending = { side: 'sell', t: tNum, spendOrQty: q };
        s.pos = 0;
        return '{"action":"sell","pct":100}\n';
      }
      return HOLD;
    }
  } else if (e < (eqPeak * (GUARD_DEN - GUARD_NUM)) / GUARD_DEN) {
    guardOn = true;
    flatUntil = step + GUARD_COOL_STEPS;
    eqPeak = e;
    if (s.pos > 0) {
      const q = s.qty;
      s.pending = { side: 'sell', t: tNum, spendOrQty: q };
      s.pos = 0;
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }
  if (step < flatUntil) return HOLD;

  // --- momentum over the last L candles ---
  // Exact rational comparison (no flooring): trend > thr  <=>  (k-old)*1000 > thr*old.
  // This matches the float momentum comparison in the Python simulator exactly
  // (a floored integer trend would disagree at the boundary, e.g. true 3.5
  // thousandths: float says >3, floor says 3, 3>3 is false).
  let aboveEntry: boolean | null = null; // momentum > next entry threshold
  let belowExit = false; // momentum < exit threshold
  if (s.closes.length > L) {
    const old = s.closes[0];
    const diff = (k - old) * 1000n;
    aboveEntry = diff > ENTRY_THRS[s.pos] * old;
    belowExit = diff < EXIT_THR * old;
  }

  // --- exit on trend reversal ---
  if (s.pos > 0 && belowExit) {
    const q = s.qty;
    s.pending = { side: 'sell', t: tNum, spendOrQty: q };
    s.pos = 0;
    s.coolUntil = step + COOL_STEPS;
    return '{"action":"sell","pct":100}\n';
  }
  // --- scale-in entry: buy when momentum crosses the next threshold ---
  if (s.pos < MAX_POS && step >= s.coolUntil && aboveEntry === true) {
    const want = (e * BigInt(BUY_PCT)) / 100n;
    // The replay rejects a buy when want exceeds the BTC balance less waiting buys.
    // Waiting buys are this bot's own pending buys; mirror that check.
    let waiting = 0n;
    for (const [, st] of assets) {
      if (st.pending !== null && st.pending.side === 'buy') waiting += st.pending.spendOrQty;
    }
    if (want > btc - waiting) return HOLD;
    s.pending = { side: 'buy', t: tNum, spendOrQty: want };
    s.pos += 1;
    return `{"action":"buy","pct":${BUY_PCT}}\n`;
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  const out = decide(line);
  if (!process.stdout.write(out)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
