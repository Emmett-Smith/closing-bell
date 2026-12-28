# Rules, written before the held-out days were scored

Written Dec 28 2026. The held-out days are Dec 16, 17, 18 2025, May 15, May 18 and Jun 12 2026. Their files were downloading while this was written; nobody had scored them or looked at their prices. A day that can't be read is reported as missing, not replaced.

**What is forecast.** For each stock, the move from the middle of its current quote to NASDAQ's official closing price, minus the typical stock's move, at 19 moments from 3:50:30 to 3:59:30 PM New York time. Stocks count if they cost $5 or more, usually trade with a spread of 0.25% or less, and have at least $500,000 in the auction at 3:50:30. Funds are left out.

**The forecast.** The average of two models trained on nine other days (Dec 2019 to Dec 12 2025): 150 small decision trees on 30 numbers, and a straight-line rule on five. Both are saved in `study/locked.gbm` and `study/locked_rule.json`. This mix was picked on the nine days by leaving one out at a time (`study/blend.py`), so its scores there are a little flattering.

**The baselines.** "Nothing changes" (the current price is the forecast) and the exchange's own indicated price.

**What I expect** (the nine-day result in brackets):

1. At 3:55:30 the average miss is 1% to 5% smaller than nothing-changes (3.1%), and smaller on at least 5 of 6 days (9 of 9).
2. At 3:59:30 it is 7% to 15% smaller (11.6%), on every day.
3. Before 3:54 the gain is under 2% (0.7% to 1.2%).
4. The straight-line rule is within 1.5 points of the trees at both times.
5. At 3:55 to 3:56 the exchange's indicated price misses by more than the current price does.
6. For the fifth of stocks the forecast is surest about at 3:55:30, it picks the right side 60% to 70% of the time (67% for the rule alone). The average move its way is about 1 to 2 times half the spread. That is before fees and before the act of trading moves the price, so it is not a claim that this makes money.

The held-out days are scored once, by `python study/final.py score`, which refuses to run twice.
