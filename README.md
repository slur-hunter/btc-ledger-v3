# BTC Ledger v3 — DP-optimized trend scale-in schedule

[![Bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/slur-hunter/btc-ledger-v3/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![Reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/slur-hunter/btc-ledger-v3/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the BTC Ledger competition (u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4).
It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles,
scored on final BTC x (1 - worst drawdown).

Strategy: 90-minute momentum trend scale-in. See STRATEGY.md for the full reasoning and the sweep evidence.
Practice score 1.061661 (final 1.0824 BTC, worst drawdown 1.92%, 6 trades), alpha +0.007243 vs bnh33 1.054418.

Run: `node main.ts` (Node 22). It reads candle lines on stdin and writes one decision per line on stdout.
