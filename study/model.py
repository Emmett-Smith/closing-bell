"""Forecast each closing price from what everyone could see at a moment in the last ten minutes.
Target: the move from the current middle price to the official close, minus the typical stock's move, in units of the
stock's own usual wobble. Everything a feature uses is stamped at or before the moment it is used."""

import subprocess, tempfile
from common import *

TIMES = np.arange(30, 600, 30)  # seconds after 15:50
NAMES = """left money spread wobble imb imb_first imb_1m imb_vs_trading paired_growth ref near far near_ref has_near quote_lean
flow_1m flow_5m ret_10s ret_30s ret_1m ret_5m ret_since mkt_1m mkt_5m mkt_imb imb_rel qqq_1m ref_rel near_rel size_ratio""".split()


def features(D):
    """X[stock, time, feature], y (move to the close, 0.01%), scale (usual wobble until the close), and which rows count"""
    u = np.flatnonzero(D.use)
    P, m = D.P, D.mid[u]
    lm = np.log(m)
    for k in range(1, lm.shape[1]):  # carry the last known price over gaps
        g = np.isnan(lm[:, k])
        lm[g, k] = lm[g, k - 1]
    r5 = 1e4 * np.diff(lm, axis=1)
    wob = np.sqrt(np.nanmean(np.clip(r5[:, : P - 1], -60, 60) ** 2, 1)) + 0.3  # one 5-second step, 15:40 to 15:50
    A = {k: v[u] for k, v in D.a.items()}
    tot = A["paired"] + np.abs(A["imb"]) + 1
    f = A["imb"] / tot
    buy, sell = D.q["buy"][u], D.q["sell"][u]
    money = A["paired"] * m[:, P:] + 1
    w = np.nan_to_num(np.sqrt(money[:, 6]))
    X, Y, SC, OK = [], [], [], []
    med = lambda z: np.nanmedian(z)
    qqq = np.log(D.fund["QQQ"])
    for s in TIMES:
        k = s // 5
        j = P + k
        mid = m[:, j]
        bp = lambda p: np.where((p > 0), 1e4 * np.log(np.where(p > 0, p, 1) / mid), 0.0)
        left = 600 - s
        scale = wob * np.sqrt(left / 5 + 4)
        ret = lambda n: 1e4 * (lm[:, j] - lm[:, j - n])
        flow = lambda n: (buy[:, j] - buy[:, j - n] - sell[:, j] + sell[:, j - n]) / (buy[:, j] - buy[:, j - n] + sell[:, j] - sell[:, j - n] + 100)
        vol5 = buy[:, j] - buy[:, j - 60] + sell[:, j] - sell[:, j - 60] + 100
        fk = f[:, k]
        near, far, ref = bp(A["near"][:, k]), bp(A["far"][:, k]), bp(A["ref"][:, k])
        mi = np.nansum(w * fk) / np.nansum(w * ~np.isnan(fk))
        cols = [
            np.full(len(u), left), np.log10(money[:, k]), D.spread[u, j], wob, fk, fk - f[:, 1], fk - f[:, max(1, k - 12)],
            A["imb"][:, k] / vol5, np.log(A["paired"][:, k] + 1) - np.log(A["paired"][:, 1] + 1),
            ref / scale, near / scale, far / scale, np.where(A["near"][:, k] > 0, near - ref, 0) / scale, A["near"][:, k] > 0,
            (D.q["bq"][u, j] - D.q["aq"][u, j]) / (D.q["bq"][u, j] + D.q["aq"][u, j]),
            flow(12), flow(60), ret(2) / scale, ret(6) / scale, ret(12) / scale, ret(60) / scale, (ret(k) - med(ret(k))) / scale,
            np.full(len(u), med(ret(12))), np.full(len(u), med(ret(60))), np.full(len(u), mi), fk - np.nanmedian(fk),
            np.full(len(u), 1e4 * (qqq[j] - qqq[j - 12])), (ref - med(ref)) / scale, (near - med(near)) / scale, np.log(tot[:, k] / vol5),
        ]
        x = np.stack([np.asarray(c, float) for c in cols], 1)
        y = 1e4 * np.log(D.close[u] / mid)
        ok = ~np.isnan(x).any(1) & ~np.isnan(y) & (D.spread[u, j] > 0) & (D.spread[u, j] < 60) & (np.abs(y) < 1000)
        X.append(np.where(np.isnan(x), 0, x)), Y.append(y), SC.append(scale), OK.append(ok)
    X, Y, SC, OK = np.stack(X, 1), np.stack(Y, 1), np.stack(SC, 1), np.stack(OK, 1)
    mk = np.array([np.median(Y[OK[:, t], t]) for t in range(len(TIMES))])
    return dict(day=D.day, X=X.astype("f4"), y=Y, scale=SC, ok=OK, mkt=mk, idx=u, name=[D.name[i] for i in u], half=D.spread[u][:, P + TIMES // 5] / 2,
                money=D.money[u], near=np.stack([np.where(A["near"][:, t // 5] > 0, 1e4 * np.log(np.maximum(A["near"][:, t // 5], 1e-9) / m[:, P + t // 5]), np.nan) for t in TIMES], 1),
                ref=np.stack([1e4 * np.log(A["ref"][:, t // 5] / m[:, P + t // 5]) for t in TIMES], 1))


def load(day):
    f = f"{ROOT}/data/feat/{day}.npz"
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f), exist_ok=True)
        np.savez_compressed(f, **features(Day(day)))
    return dict(np.load(f))


def gbm(*a):
    return subprocess.run([f"{ROOT}/engine/gbm", *map(str, a)], check=True, capture_output=True, text=True).stdout


def train(X, y, model, trees=150, depth=5, rate=0.05, leaf=400):
    with tempfile.TemporaryDirectory() as d:
        X.astype("f4").tofile(f"{d}/x"), y.astype("f4").tofile(f"{d}/y")
        gbm("train", f"{d}/x", f"{d}/y", len(y), X.shape[1], model, trees, depth, rate, leaf)


def predict(X, model):
    with tempfile.TemporaryDirectory() as d:
        X.astype("f4").tofile(f"{d}/x")
        gbm("predict", f"{d}/x", len(X), X.shape[1], model, f"{d}/p")
        return np.fromfile(f"{d}/p", "f4").astype(float)


def rows(D):
    """Flat training rows of a day: features, relative move in wobbles (clipped)"""
    m = D["ok"]
    y = np.clip((D["y"] - D["mkt"]) / D["scale"], -4, 4)
    return D["X"][m], y[m]


LIN = [NAMES.index(n) for n in "imb_rel near_rel ref_rel imb_vs_trading ret_since".split()]


def linfit(Ds):
    """The simple rule: one straight-line fit per moment on five obvious numbers"""
    B = []
    for t in range(len(TIMES)):
        X = np.concatenate([np.clip(D["X"][D["ok"][:, t], t][:, LIN], -5, 5) for D in Ds])
        y = np.concatenate([np.clip(((D["y"] - D["mkt"]) / D["scale"])[D["ok"][:, t], t], -4, 4) for D in Ds])
        B.append(np.linalg.solve(X.T @ X + 200 * np.eye(X.shape[1]), X.T @ y))
    return np.array(B)


def linpred(D, B):
    return np.einsum("stf,tf->st", np.clip(D["X"][:, :, LIN], -5, 5), B) * D["scale"]


def gpred(D, model):
    p = np.zeros(D["ok"].shape)
    p[D["ok"]] = predict(D["X"][D["ok"]], model)
    return p * D["scale"]


def score(D, p, t):
    """Average miss in 0.01% on the relative move, for doing nothing and for a forecast"""
    m = D["ok"][:, t]
    y = (D["y"] - D["mkt"])[m, t]
    return np.abs(y).mean(), np.abs(y - p[m, t]).mean(), m.sum()
