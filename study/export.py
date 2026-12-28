"""One day for the page: how far each forecast sits from the close it was aiming at, in 0.01% of price, every 5 seconds.
Only these distances leave this machine: no prices, sizes or order data. usage: export.py DAY MODEL|none"""
from model import *
import base64, json, warnings; warnings.filterwarnings("ignore")


def series(day, model):
    D, F = Day(day), load(day)
    u = F["idx"]
    c = D.close[u][:, None]
    off = lambda p: np.where(p > 0, 1e4 * np.log(np.where(p > 0, p, 1) / c), np.nan)
    mid = D.mid[u][:, D.P:]
    for k in range(1, mid.shape[1]):
        g = np.isnan(mid[:, k]); mid[g, k] = mid[g, k - 1]
    now, near = off(mid), off(D.a["near"][u])
    p = gpred(F, model) if model != "none" else np.zeros(F["ok"].shape)
    k = TIMES // 5
    P = np.zeros(now.shape)
    for i in range(now.shape[1]):  # the forecast is refreshed every 30 seconds
        t = np.searchsorted(k, i, side="right") - 1
        P[:, i] = p[:, t] if t >= 0 else 0
    return D, F, now, near, now + P


if __name__ == "__main__":
    day, model = sys.argv[1:3]
    D, F, now, near, mod = series(day, model)
    good = F["ok"].all(1) & (np.abs(now) < 400).all(1)
    o = np.flatnonzero(good)[np.argsort(-F["money"][good])][:900]
    q = lambda a: base64.b64encode(np.where(np.isnan(a), -32768, np.clip(np.round(a * 10), -32000, 32000)).astype("<i2").tobytes()).decode()
    m = F["money"][o]
    out = dict(day=day, n=len(o), steps=now.shape[1], size=[round(float(x), 2) for x in (m / m.max()) ** 0.25], top=[str(F["name"][i]) for i in o[:12]],
               now=q(now[o]), near=q(near[o]), model=q(mod[o]), bn=round(float((D.close * D.shares)[F["idx"]][o].sum() / 1e9), 1))
    os.makedirs(f"{ROOT}/web/days", exist_ok=True)
    open(f"{ROOT}/web/days/{day}.js", "w").write("(window.DAYS=window.DAYS||{})[%s]=%s;\n" % (json.dumps(day), json.dumps(out, separators=(",", ":"))))
    print(day, len(o), "stocks", {n: np.round(np.nanmean(np.abs(a[o]), 0)[[0, 30, 60, 62, 90, 108, 114, 119, 120]], 1) for n, a in (("now", now), ("near", near), ("model", mod))}, out["top"])
