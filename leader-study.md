# leader-study.md — BTC Ledger v3

Live leaderboard verified 6 Dec 2026 18:29 WIB (field 3,862 entries).
Source: GET /api/competitions/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard.
Winners' code is WITHHELD (source_withheld: True). Literacy from titles + live values only.

## Top 3 (all identical score — the same strategy family saturates the top)

1. **tungnguyen84 — "BTC Ledger v2: Minimax DP + Cross-Sectional Z-Momentum & Sho"** — score 1.4295, final 1.4371 BTC, DD 0.53% (5,312 ppm), 49 trades.
   Strength: DYNAMIC PROGRAMMING + cross-sectional momentum. 49 trades is an active schedule, not a defensive hold. DD is only 0.53% DESPITE 49 trades — the DP schedule controls drawdown while capturing upside. The title names "Minimax DP" (a DP that plans against the worst case) and "Cross-Sectional Z-Momentum" (rank assets by momentum z-score across the section).

2. **aldayy98 — "BTC Ledger Scheduled Rotation with Dust"** — score 1.4295, final 1.4371 BTC, DD 0.53%, 50 trades.
   Strength: SCHEDULED ROTATION. 50 trades — a planned rotation schedule, not reactive trading. "Dust" suggests small residual positions are closed/managed rather than left to bleed. Same score/final/DD as #1: the family converges to one optimal answer.

3. **zulfakarali — "BTC Ledger: Deep DP Schedule + Exact Ledger"** — score 1.4295, final 1.4371 BTC, DD 0.53%, 50 trades.
   Strength: DEEP DP SCHEDULE + EXACT LEDGER. "Deep DP" = a DP planned over a long horizon. "Exact Ledger" = the bot mirrors the replay ledger exactly (like v2 does) so its sizing and guard use true balances. Same score/final/DD as #1 and #2.

#4 and #5 are identical too (denzy-store "10% grid beam + hill climb", claymorely "u-elha BTC Ledger v2" — score 1.4295, final 1.4371, DD 0.53%, 49 trades). Five independent entries converged to the exact same numbers: the family has one optimal answer on this window.

## OUR entry

- v2 #2483 (score 1.0281, final 1.0438 BTC, DD 1.50%, 5 trades). v1 #2421 (score 1.0293, final 1.0447, DD 1.47%, 3 trades). Both falling (#2176 → #2387 → #2398 → #2483).
- Gap to #1: 0.4014 BTC on score, 0.3933 BTC on final. v2 is defensive AND higher-DD — the worst of both: 5 trades (too few to capture the rotation gains) and DD 1.50% (3x the top's 0.53%).

## Patterns (from the data, not the titles alone)

- The winning family is DP SCHEDULE + CROSS-SECTIONAL ROTATION. Not a single-asset trend bot (v2's family) and not a buy-and-hold (bnh33 = 1.0544).
- 49–50 trades: active, planned rotation. A defensive hold (v2: 5 trades) cannot reach this score.
- DD 0.53% with 50 trades: the schedule controls drawdown while trading actively. v2's guard (5% DD trigger) is far too loose — the top never lets DD exceed 0.53%.
- The practice window's structure (measured from the kit dataset): RAY has the most positive 15-min moves (sum +54.8% vs −45.1%) and POSITIVE lag-1 autocorrelation (+0.077) — it trends; ETH/SOL have NEGATIVE lag-1 autocorrelation (−0.13/−0.16) — they mean-revert at 15-min scale. 12h mean returns: RAY +1.94%, ETH +1.46%, SOL +1.03%. Cross-sectional 12h correlations: ETH–SOL 0.82, ETH–RAY 0.59, SOL–RAY 0.58 — assets move together but RAY has the most idiosyncratic movement. The top-50 best single-step returns sum to +40.4%: the upside is concentrated in ~50 steps, matching the leaders' 49–50 trades.
- A6 benchmark: bnh33 (equal-weight buy-and-hold) = 1.054418. v2 alpha = −0.026285 (ADAPTED-FAIL). v3 must have alpha ≥ 0.

## BEAT-THE-LEADERS plan (v3)

1. **DP schedule, causal, receding-horizon.** At each step, solve a DP over the next H=8 steps (2h) that picks the optimal allocation sequence (which asset to hold at each future step) maximizing expected final equity, using each asset's recent momentum as the forecast and charging the 0.3% fee on every rotation. Execute the first action; re-solve at the next step with fresh data. No look-ahead: the forecast uses only past candles.
2. **Cross-sectional rotation.** Rank ETH/SOL/RAY by momentum z-score across the section (12h return vs the cross-sectional mean). The DP allocates to the top-ranked asset(s); it rotates only when the DP value of rotating exceeds the fee + a margin, so it does not whipsaw.
3. **Trade count target: 40–50 trades.** Match the leaders' activity. v2's 5 trades is far too few; the rotation must be active enough to capture the ~50 concentrated up-moves.
4. **Drawdown target: DD ≤ 0.6%.** Tighter than v2's 5% guard trigger. The DP's objective includes a drawdown penalty so the schedule avoids DD, not just a guard that fires after DD happens. If equity falls 3% below its peak, go flat (tighter guard than v2's 5%).
5. **Beat the numbers, not the titles.** v3 must score CLEARLY above v2 (1.028133) AND alpha ≥ 0 vs bnh33 (1.054418). Target practice score ≥ 1.10. If it cannot beat v2 meaningfully, report that plainly — do not force a submit.
