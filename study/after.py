"""Checks made after the held-out days were scored. Nothing is refitted; these explain the locked forecast's results.
usage: after.py -> study/after.json"""
import json
from final import *

Z = [6, 10, 14, 16, 17, 18]  # 3:53:30 3:55:30 3:57:30 3:58:30 3:59:00 3:59:30


def day(d):
    D, F = Day(d), load(d)
    u, p = F["idx"], forecast(F)
    bid, ask, mid = (x[u][:, D.P:].copy() for x in (D.q["bid"], D.q["ask"], D.mid))
    for a in (bid, ask, mid):
        for k in range(1, a.shape[1]):
            g = np.isnan(a[:, k]); a[g, k] = a[g, k - 1]
    c = D.close[u]
    out = {}
    for t in Z:
        k, m = TIMES[t] // 5, F["ok"][:, t]
        y = F["y"][m, t] - F["mkt"][t]
        q, w = p[m, t], F["money"][m]
        r = dict(n=int(m.sum()), right=float(np.mean((np.sign(y) == np.sign(q))[np.abs(y) > 0.5])))
        e = np.quantile(q, np.linspace(0, 1, 11)); b = np.clip(np.searchsorted(e, q, side="right") - 1, 0, 9)
        r["deciles"] = [[float(q[b == j].mean()), float(y[b == j].mean())] for j in range(10)]
        big = np.abs(q) >= np.quantile(np.abs(q), .8); s = np.sign(q)
        # how much of the move is the quote itself moving, and how much is the auction landing off the middle?
        me = 1e4 * np.log(mid[m, -1] / mid[m, k]); me = me - np.median(me)
        r["quote_part"] = float(np.nanmean((me * s)[big])); r["all_move"] = float((y * s)[big].mean())
        # trade it: cross the spread now (or 5 s later), get out in the closing auction, equal dollars each
        for lag in (0, 1):
            j = min(k + lag, 120)
            buy = 1e4 * np.log(c[m] / ask[m, j]); sell = 1e4 * np.log(bid[m, j] / c[m])
            pnl = np.where(q > 0, buy, sell)
            fee = 1e4 * (0.0030 + 0.0016) / c[m]
            L, S = big & (q > 0), big & (q < 0)  # equal money long and short, so the market's own move cancels
            r[f"trade{lag}"] = [float((pnl[L].mean() + pnl[S].mean()) / 2), float(((pnl - fee)[L].mean() + (pnl - fee)[S].mean()) / 2), int(L.sum()), int(S.sum())]
        # which number does the work: score the plain sign of the imbalance too
        im = F["X"][m, t][:, NAMES.index("imb_rel")]
        r["imb_right"] = float(np.mean((np.sign(y) == np.sign(im))[(np.abs(y) > 0.5) & (im != 0)]))
        out[int(TIMES[t])] = r
    return out


if __name__ == "__main__":
    A = {d: day(d) for d in FINAL}
    json.dump(A, open(f"{ROOT}/study/after.json", "w"), indent=1)
    for t in Z:
        s = int(TIMES[t]); R = [A[d][s] for d in FINAL]
        g = lambda k: np.array([r[k] for r in R])
        print(s, "right", g("right").round(3), g("right").mean().round(3), "imb only", g("imb_right").mean().round(3))
        print("   surest fifth move", g("all_move").round(1), "of it the quote", g("quote_part").round(1))
        print("   trade now, before/after fees", g("trade0")[:, 0].round(1), g("trade0")[:, 1].round(1), "| 5 s late", g("trade1")[:, 0].round(1), g("trade1")[:, 1].round(1), "n", g("trade0")[:, 2:].mean(0))
        print("   deciles", np.array([r["deciles"] for r in R]).mean(0).round(1).tolist())
