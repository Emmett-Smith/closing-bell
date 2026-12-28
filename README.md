# The closing bell

Every stock on NASDAQ gets its closing price from one big auction at 4:00 PM. For the ten minutes before it, the exchange announces how the auction is shaping up. This project forecasts about 860 closing prices a day from those public announcements, and tests the forecast on six days it had never seen.

**[Open it](https://emmett-smith.github.io/closing-bell/web/)** (runs in your browser; you can play against the model)

![Each bead is a stock and the floor is its closing price. The exchange's own guesses snap into place just before 3:58](screenshots/bell.gif)

Each bead is a stock. The floor is the price it will close at, and a bead's height is how far off a guess still is.

## What I found

1. **The close is predictable in the last minute.** Thirty seconds before the end, the forecast missed by 12% less than the current price did, and was better on all six days. Before 3:58 it barely helped.
2. **There is almost no money in it.** The stocks it was surest about moved its way by $7.50 per $10,000. Only $1.10 of that was the price moving. The rest was the auction landing on the buyers' or sellers' side of the gap between the two prices, and you pay that gap to get in. After typical fees the result was −$0.85.
3. **Don't trust the exchange's own estimate before 3:58.** For its first two and a half minutes it missed by nearly six times as much as the current price. 3:58 is the deadline for orders with a price limit. In the half minute before it, new orders took up 34% to 53% of the shares still left over, and the estimate snapped into place.
4. **The simple rule beat the fancy one.** A straight line on five numbers did better at 3:59:30 than 150 decision trees on thirty.

![The exchange's guess against the current price, second by second](screenshots/snap.jpg)

![How much closer the forecast gets than the current price](screenshots/gain.jpg)

## What I said would happen

The model was locked and these were committed before the six days were scored ([RULES.md](RULES.md)).

| Prediction | Result | |
| --- | --- | --- |
| At 3:59:30, misses are 7% to 15% smaller than the current price's, every day | 12.2%, six of six days | Held |
| At 3:55:30, 1% to 5% smaller, on at least five of six days | 0.4%, four of six | **Failed** |
| Before 3:54 the gain is under 2% | 0.9% at most | Held |
| The straight-line rule is within 1.5 points of the trees at both times | 13.5% against 9.0% at 3:59:30 | **Failed** |
| At 3:55 to 3:56 the exchange's estimate is worse than the current price | Nearly six times worse | Held |
| At 3:55:30, the surest fifth of calls is right 60% to 70% of the time and moves 1 to 2 times half the gap | 59.6%, 0.7 times | **Failed** |

It was weaker in 2026 (7% at 3:59:30) than in December 2025 (18%), and weakest on the last day (3%). Three days is too few to call that a trend.

## Why it isn't free money

![From the move, to the gap, to the fees](screenshots/money.jpg)

I worked this out after scoring, so it explains the result and does not test anything. Each dot is a day. The trade buys or sells at the real price at 3:59:30 and gets out in the auction, with equal money on both sides. Fees are taken as 0.46¢ a share. Real orders would also move the price.

## How it works

1. **Start in the middle.** One day of NASDAQ data is a compressed file of up to 18 GB, and only the end matters here. A gzip file can't normally be opened partway, because each piece copies from the 32 KB before it. `engine/inflate_mid.h` finds where a block starts, decodes with a stand-in for every missing byte, and works out what those bytes were as it goes. On a made-up day, no byte differs from the original.
2. **Rebuild the prices.** `engine/grab.c` replays every order to get the best prices every five seconds, and keeps each auction announcement and closing price.
3. **Forecast.** At 19 moments, a straight-line rule and a set of small decision trees (written from scratch in C++) each guess how far a stock will move against the typical stock. The forecast is their average.
4. **Test.** Nine days for building, from December 2019 to December 12, 2025. Six later days for one scoring run.

`tests/test_no_peeking.py` scrambles everything after a moment, closing prices included, and checks that no input at that moment changes.

## What it leaves out

- Six test days is few, and three of them are consecutive.
- Only NASDAQ-listed stocks with a small gap and at least $500,000 in the auction.
- Other exchanges, futures and news, which can all move first.
- Nobody reacts to my trades, because there are none.

NASDAQ's data is not in this repository. The page holds distances from the close, not prices or orders.

## Run it

```bash
python3 -m http.server          # then open localhost:8000/web/
```

To redo the study you need a C and C++ compiler and Python with NumPy. The downloads take a few hours.

```bash
cc -O3 -o engine/grab engine/grab.c -lz && c++ -O3 -std=c++17 -o engine/gbm engine/gbm.cpp
python tests/test_middle.py     # start in the middle of a made-up day, compare every byte
engine/all.sh build && engine/all.sh final
python tests/test_no_peeking.py
python study/blend.py           # how the model was picked, on the nine days only
python study/final.py score     # refuses to run twice; results are in study/final.json
python study/after.py           # the money, worked out afterwards
python study/rush.py            # the half minute before 3:58
python study/export.py          # files for the page
```

Sister project: [Stand in line](https://github.com/Emmett-Smith/stand-in-line), on what a place in an exchange's queue is worth. Built with AI assistance. Data: [NASDAQ's public sample files](https://emi.nasdaq.com/ITCH/Nasdaq%20ITCH/) and its [closing auction guide](https://nasdaqtrader.com/content/productsservices/Trading/ClosingCrossfaq.pdf). [three.js](https://threejs.org) draws the beads. Not trading advice.
