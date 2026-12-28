"""One day's closing auction as arrays: stocks down, time across."""
import gzip, os, sys, glob
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 2019-01-30 is left out: that winter the exchange still said nothing until 3:55
BUILD = "2019-03-27 2019-07-30 2019-08-30 2019-10-18 2019-10-30 2019-12-30 2020-01-30 2021-07-13 2021-08-13 2025-12-08 2025-12-09 2025-12-10 2025-12-11 2025-12-12".split()
FINAL = "2025-12-16 2025-12-17 2025-12-18 2026-05-15 2026-05-18 2026-06-12".split()
NT = np.dtype([("t", "<u8"), ("loc", "<u4"), ("paired", "<u4"), ("imb", "<u4"), ("far", "<u4"), ("near", "<u4"), ("ref", "<u4"), ("dir", "S1"), ("var", "S1"), ("pad", "<u2")])
QT = np.dtype([("sec", "<u4"), ("loc", "<u2"), ("flags", "<u2"), ("bid", "<u4"), ("ask", "<u4"), ("bq", "<u4"), ("aq", "<u4"), ("buy", "<u4"), ("sell", "<u4"), ("last", "<u4")])
CT = np.dtype([("t", "<u8"), ("sh", "<u8"), ("loc", "<u4"), ("px", "<u4")])
SEC = np.arange(57000, 57601, 5)  # 15:50 to 16:00
PRE = np.arange(56400, 57000, 5)
FUNDS = ["SPY", "QQQ", "IWM"]


class Day:
    def __init__(self, day):
        self.day = day
        rd = lambda n, dt: np.frombuffer(gzip.open(f"{ROOT}/raw/{day}/{n}.bin.gz").read(), dt)
        n, q, c = rd("noii", NT), rd("quotes", QT), rd("cross", CT)
        info = [l.split() for l in open(f"{ROOT}/raw/{day}/names.txt")]
        px = dict(zip(c["loc"].tolist(), zip(c["px"].tolist(), c["sh"].tolist())))
        rows = [x for x in info if x[7] == "keep=1" and int(x[0]) in px and px[int(x[0])][0] and x[3] in "ACO" and "etp=Y" not in x]
        self.name = [x[1] for x in rows]
        loc = np.array([int(x[0]) for x in rows])
        at = np.full(65536, -1)
        at[loc] = np.arange(len(loc))
        self.close = np.array([px[l][0] / 1e4 for l in loc])
        self.shares = np.array([px[l][1] for l in loc], float)
        K, S = len(loc), len(SEC)
        # quotes on the 5-second grid (15:40 on)
        allsec = np.concatenate([PRE, SEC])
        self.q = {}
        i, j = at[q["loc"]], (q["sec"].astype(int) - 56400) // 5
        ok = i >= 0
        for f in ("bid", "ask", "bq", "aq", "buy", "sell", "last"):
            a = np.full((K, len(allsec)), np.nan)
            a[i[ok], j[ok]] = q[f][ok] / (1e4 if f in ("bid", "ask", "last") else 1)
            self.q[f] = a
        # funds
        floc = {x[1]: int(x[0]) for x in info}
        self.fund = {}
        for f in FUNDS:
            m = np.full(len(allsec), np.nan)
            z = q[q["loc"] == floc[f]]
            m[(z["sec"].astype(int) - 56400) // 5] = (z["bid"] / 2e4 + z["ask"] / 2e4)
            self.fund[f] = m
        # the newest announcement at or before each grid time
        i = at[n["loc"]]
        ok = i >= 0
        n, i = n[ok], i[ok]
        g = np.searchsorted(SEC * 10**9, n["t"].astype(np.int64), side="left")  # first grid time that knows it
        self.a = {}
        sgn = np.where(n["dir"] == b"B", 1.0, np.where(n["dir"] == b"S", -1.0, 0.0))
        keep = g < S
        for f, v in (("paired", n["paired"].astype(float)), ("imb", n["imb"] * sgn), ("far", n["far"] / 1e4), ("near", n["near"] / 1e4), ("ref", n["ref"] / 1e4), ("age", n["t"] / 1e9)):
            a = np.full((K, S), np.nan)
            a[i[keep], g[keep]] = v[keep]  # later ones overwrite earlier ones in the same 5 seconds
            for k in range(1, S):
                m = np.isnan(a[:, k])
                a[m, k] = a[m, k - 1]
            self.a[f] = a
        self.mid = (self.q["bid"] + self.q["ask"]) / 2
        self.spread = 1e4 * (self.q["ask"] - self.q["bid"]) / self.mid
        self.P = len(PRE)
        with np.errstate(all="ignore"):
            m0 = self.mid[:, self.P]
            med = np.nanmedian(self.spread[:, self.P - 12 : self.P], 1)
            self.money = (self.a["paired"][:, 6] + np.abs(self.a["imb"][:, 6])) * m0
            self.use = (m0 >= 5) & (med <= 25) & (med > 0) & (self.money >= 5e5)
        self.med = med


if __name__ == "__main__":
    import warnings; warnings.filterwarnings("ignore")
    for d in sys.argv[1:]:
        D = Day(d)
        u = D.use
        print(d, len(D.name), "used", u.sum(), "median spread", np.nanmedian(D.med[u]), "auction $bn", (D.close * D.shares)[u].sum() / 1e9)
        r = D.a["ref"][u]; b = D.q["bid"][u][:, D.P:]; a = D.q["ask"][u][:, D.P:]
        ok = ~np.isnan(r) & ~np.isnan(b)
        print(" reference price inside our quotes", np.mean(((r >= b - 1e-6) & (r <= a + 1e-6))[ok]))
        for s in (57005, 57030, 57120, 57240, 57305, 57360, 57480, 57540, 57570, 57590, 57595, 57600):
            k = (s - 57000) // 5
            mid = D.mid[u][:, D.P + k]; y = 1e4 * np.log(D.close[u] / mid)
            nr = D.a["near"][u][:, k]; nr = np.where(nr > 0, nr, np.nan); ref = D.a["ref"][u][:, k]; far = D.a["far"][u][:, k]
            im = D.a["imb"][u][:, k] / (D.a["paired"][u][:, k] + np.abs(D.a["imb"][u][:, k]))
            g = ~np.isnan(y) & ~np.isnan(im) & (np.abs(y) < 500)
            e = lambda p: np.nanmean(np.abs(1e4 * np.log(D.close[u] / p))[g])
            f = lambda p: np.nanmedian(np.abs(1e4 * np.log(D.close[u] / p))[g])
            y2 = y[g] - np.median(y[g])
            print(f"  {s-57000:4d}s mean|y| {e(mid):5.1f} med {f(mid):5.1f} | ref {e(ref):5.1f} | near {e(nr):5.1f} med {f(nr):5.1f} | mkt {np.median(y[g]):5.1f} | corr(imb,y) {np.corrcoef(im[g],y[g])[0,1]:.3f} rank {np.corrcoef(im[g].argsort().argsort(), y2.argsort().argsort())[0,1]:.3f}")
