"""What the page needs: every held-out day as distances from the close, the game's auctions, and the chart numbers.
Only distances in 0.01% of price leave this machine: no prices, sizes or order data. usage: export.py"""
from final import *
import base64


def carry(a):
    a = a.copy()
    for k in range(1, a.shape[1]):
        g = np.isnan(a[:, k]); a[g, k] = a[g, k - 1]
    return a


def series(day):
    D, F = Day(day), load(day)
    u = F["idx"]
    c = D.close[u][:, None]
    off = lambda p: np.where(p > 0, 1e4 * np.log(np.where(p > 0, p, 1) / c), np.nan)
    now, near = off(carry(D.mid[u][:, D.P:])), off(D.a["near"][u])
    p = forecast(F)
    P = np.zeros(now.shape)
    for i in range(now.shape[1]):
        # refreshed every 30 seconds; in between, the expected move shrinks with the time left
        t = np.searchsorted(TIMES, i * 5, side="right") - 1
        P[:, i] = p[:, t] * (600 - i * 5) / (600 - TIMES[t]) if t >= 0 else 0
    return D, F, now, near, now + P, p


def page(day, D, F, now, near, mod):
    good = F["ok"].all(1) & (np.abs(now) < 400).all(1)
    o = np.flatnonzero(good)[np.argsort(-F["money"][good])]
    q = lambda a: base64.b64encode(np.where(np.isnan(a), -32768, np.clip(np.round(a * 10), -32000, 32000)).astype("<i2").tobytes()).decode()
    m = F["money"][o]
    out = dict(day=day, n=len(o), steps=now.shape[1], size=[round(float(x), 2) for x in (m / m.max()) ** 0.25], top=[str(F["name"][i]) for i in o[:12]],
               now=q(now[o]), near=q(near[o]), model=q(mod[o]), bn=round(float((D.close * D.shares)[F["idx"]][o].sum() / 1e9), 1))
    os.makedirs(f"{ROOT}/web/days", exist_ok=True)
    open(f"{ROOT}/web/days/{day}.js", "w").write("(window.DAYS=window.DAYS||{})[%s]=%s;\n" % (json.dumps(day), json.dumps(out, separators=(",", ":"))))
    print(day, len(o), "stocks", {n: np.round(np.nanmean(np.abs(a[o]), 0)[[60, 66, 96, 114, 120]], 1).tolist() for n, a in (("now", now), ("near", near), ("model", mod))}, out["top"])


FROM, T = 96, 114  # the game shows 3:58 to 3:59:30, then the close


def rounds(day, D, F, now, near, p, rng, n=25):
    """n auctions drawn at random from this day, among those where the answer is at least $1 in $10,000"""
    ok = F["ok"][:, -1] & (np.abs(now) < 400).all(1)
    y = F["y"][:, -1] - F["mkt"][-1]
    pick = rng.choice(np.flatnonzero(ok & (np.abs(y) >= 1)), n, replace=False)
    med = np.median(now[ok], 0)
    im = F["X"][:, -1, NAMES.index("imb")]
    r1 = lambda v: round(float(v), 1)
    out = []
    for i in pick:
        path = (now[i] - med)[FROM:] - (now[i] - med)[FROM]
        end = path[T - FROM] + y[i]
        out.append(dict(p=[r1(v) for v in path] + [r1(end)], im=round(float(im[i]), 3), typ=round(float(np.median(im[ok])), 3), near=r1(F["near"][i, -1]), m=r1(p[i, -1]), h=r1(F["half"][i, -1])))
    return out


if __name__ == "__main__":
    rng = np.random.default_rng(1)
    R, fine = [], []
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as pool:
        done = list(pool.map(series, FINAL))
    for d, (D, F, now, near, mod, p) in zip(FINAL, done):
        page(d, D, F, now, near, mod)
        fine.append([np.nanmedian(np.abs(a[:, 61:120]), 0) for a in (near, now)])  # every 5 seconds from 3:55:05
        R += rounds(d, D, F, now, near, p, rng)
    open(f"{ROOT}/web/rounds.js", "w").write("window.GAME=" + json.dumps(dict(cut=T - FROM, rounds=R), separators=(",", ":")) + ";\n")
    y = np.array([r["p"][-1] - r["p"][T - FROM] for r in R])
    print(len(R), "rounds; model right", np.mean([np.sign(r["m"]) for r in R] == np.sign(y)), "leftover side right", np.mean([np.sign(r["im"]) for r in R] == np.sign(y)))
    S, A = json.load(open(f"{ROOT}/study/final.json")), json.load(open(f"{ROOT}/study/after.json"))
    pct = lambda d, k: [round(100 * (1 - a / b), 2) for a, b in zip(S[d][k], S[d]["nothing"])]
    res = dict(times=TIMES.tolist(), gain={d: pct(d, "blend") for d in FINAL}, rule={d: pct(d, "rule") for d in FINAL},
               fine=np.mean(fine, 0).round(1).tolist(),
               deciles={d: [[round(x, 2) for x in v] for v in A[d]["570"]["deciles"]] for d in FINAL},
               trade={d: {k: A[d]["570"][k] for k in ("all_move", "quote_part", "trade0", "trade1", "right", "imb_right")} for d in FINAL})
    open(f"{ROOT}/web/results.js", "w").write("window.RESULTS=" + json.dumps(res, separators=(",", ":")) + ";\n")
