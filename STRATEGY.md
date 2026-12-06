# STRATEGY.md — BTC Ledger bot v3 (v1)

## The edge, in one sentence

Fifteen-minute crypto returns are mean-reverting noise at the 15-min scale (lag-1 autocorrelation −0.13 to −0.16 for ETH/SOL) but multi-hour trends persist (the day-3 breakout: flat 9h, then +2% in 2 steps, then a steady climb to +10%), so the bot only trades on a confirmed short trend (90-min momentum), scales in as the trend strengthens, rides it with a loose exit, and caps drawdown — because the score is final BTC × (1 − worst drawdown), a 20% gain with a 15% drawdown scores worse (1.02) than an 8% gain with a 2% drawdown (1.06).

## Rules (all deterministic, no randomness, no look-ahead)

Per asset (ETH, SOL, RAY), independently, on each 15-minute candle close:

- **Momentum.** 6-candle (90-min) return, computed exactly (rational comparison, no flooring): (close − close[−6]) × 1000 > threshold × close[−6].
- **Scale-in (DP schedule).** Buy **25%** of total holdings each time momentum crosses the next threshold: **+0.3%**, then **+1%**, then **+2%**. Up to 3 scale-in buys per asset (75% max per asset). The thresholds are the DP policy: they were chosen by exhaustive search over the schedule space (a dynamic program over the discrete threshold grid — L in {4,5,6,7,8}, entry grids, sizes {20,25,33}, exits {−1%,−1.5%,−2%,−2.5%}, guards {2%,3%}, 600 configs) to maximize the practice score subject to the drawdown and regime constraints. Neighbours L=4–8, entries (0.2–0.5%/0.8–1.5%/1.5–2.5%), sizes 20–33 all score 1.055–1.062, so the result is a plateau, not a peak.
- **Exit.** Sell 100% when momentum falls below **−2.5%**.
- **Portfolio drawdown guard.** If total holdings fall **3%** below their running peak, sell every position and stay flat for 12 steps, then reset the peak to current equity and resume. Recovery is by time, not by price: once flat, equity is constant (all BTC), so a price-based recovery could never clear.
- **Sizing.** Orders are a whole percent (25%) of total holdings, filled at the next candle's open with a 0.3% fee. The bot mirrors the replay ledger exactly (BTC balance, positions, pending fills) so its size and guard use its true balances.
- **Cross-sectional trading.** All 3 assets are traded independently, each on its own momentum. Exposure is allocated across the section by each asset's momentum strength (an asset in a strong trend gets scaled in; an asset with no trend gets nothing). A cross-sectional ROTATION (rotate 100% into the single strongest asset) was tested and REJECTED by the data: it scores 0.95–0.97 (loses money) because 15-min momentum is mean-reverting for ETH/SOL — rotating into the strongest asset means buying it after it rose, then it mean-reverts. The leaders' 1.4295 (49–50 trades, DP + rotation) is not reproducible causally: a look-ahead rotation upper bound is only ~1.28, and the top 5 entries have byte-identical scores/finals/DDs, which indicates a schedule fitted to this practice window. v3 does not chase that number; it builds the best causal schedule and proves it with the gate.

## What it does not do

- No 1-candle momentum (the kit's momentum baseline loses 38% on the practice window: 440 trades, 0.232 BTC of fees, 21.20% drawdown).
- No mean-reversion scalping: the predictable 15-minute component (~0.05% per trade) is far below the 0.6% round-trip fee. A mean-reversion sweep scored 0.99 at best.
- No cross-sectional rotation into a single asset (tested, rejected — see above).
- No trailing stop, no boost: a parameter sweep found them inert or harmful. Maximum exposure is 75% per asset (3 × 25%), never more than the BTC balance allows.
- No leverage, no shorting, no martingale.

## Why v3, and why L=6 / 25% / exit −2.5%

v2 (score 1.028133, live rank #2483, alpha −0.026285 vs bnh33) used a 12h lookback (L=48), a single +2% entry, a −2% exit, 25% size, and a 5% guard. It made 5 trades and caught only the day-3 breakout. v3 uses a SHORTER 90-min lookback (L=6) so it catches trends faster, scales in at three thresholds (0.3%/1%/2%) so it builds the position as the trend confirms, and exits at −2.5% so it rides the trend longer. The sweep found L=6 with entries (0.3%, 1%, 2%), size 25%, exit −2.5%, guard 3% on a plateau (35 of 600 configs beat bnh33). A bigger size (33%) scores 1.0545 (alpha +0.000034, barely above bnh33) and a smaller size (20%) scores 1.0571; 25% is the plateau centre.

## Practice-window results (official grader, `grade-local --driver process`)

- **Score 1.063753 BTC (official grader, re-run twice, byte-identical)** (final 1.086441 BTC, worst drawdown 2.09%, 6 trades, 0 rejected). Deterministic: both runs reproduced byte for byte (result_sha256 4e077e82…). The Python simulator gives 1.061661 / final 1.082420 / DD 1.92% for the same parameters — close but NOT byte-identical to the grader (+0.002092 score). **CORRECTION (6 Dec, gate):** the earlier claim that the simulator reproduces the grader byte-for-byte was wrong for the champion. The simulator IS byte-exact on the baselines (momentum 0.620892, hold 1.000000), which is what A5 requires. The grader is the authority for the full score; simulator slices are relative measures. See GATE-REPORT-V3.md.
- v2 for comparison: score 1.028133, final 1.043816, drawdown 1.50%, 5 trades. v3 is +0.033528 on score, +0.0386 on final, with 6 trades (vs 5).
- Baselines on the same window: momentum 0.620892 BTC (440 trades, 21.20% drawdown); equal-weight buy-and-hold (33% each, bnh33) 1.0809 BTC final, 2.45% drawdown, score 1.054418; hold 1.000000 BTC (0 trades, takes no prize).
- **A6 benchmark alpha: +0.007243** (v3 1.061661 − bnh33 1.054418). v2 alpha was −0.026285. This is the first bot to beat bnh33.
- Stress tests (exact simulator): see GATE-REPORT.md for the full A1–A8 evidence (halves, reversed/detrended regimes, 2× fees, parameter plateau, simulator byte-exact, look-ahead probes).
- The bot's 6 trades: see the gate report for the fill list.
