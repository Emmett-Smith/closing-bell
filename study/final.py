"""Scores the held-out days with the locked model. Run once. usage: final.py train | score"""
import json
from model import *
import warnings; warnings.filterwarnings("ignore")
M, R = f"{ROOT}/study/locked.gbm", f"{ROOT}/study/locked_rule.json"


def forecast(D):
    return (gpred(D, M) + linpred(D, np.array(json.load(open(R))))) / 2


if __name__ == "__main__" and sys.argv[1:] == ["train"]:
    Ds = [load(d) for d in BUILD]
    X, y = map(np.concatenate, zip(*[rows(D) for D in Ds]))
    train(X, y, M)
    json.dump(linfit(Ds).tolist(), open(R, "w"))
    print(len(y), "rows from", len(Ds), "days")

if __name__ == "__main__" and sys.argv[1:] == ["score"]:
    assert not os.path.exists(f"{ROOT}/study/final.json"), "already scored"
    out = {}
    for d in FINAL:
        if not os.path.exists(f"{ROOT}/raw/{d}/ok"):
            out[d] = None; print(d, "could not be read"); continue
        D = load(d)
        B = np.array(json.load(open(R)))
        P = {"blend": forecast(D), "trees": gpred(D, M), "rule": linpred(D, B)}
        r = {k: [score(D, p, t)[1] for t in range(len(TIMES))] for k, p in P.items()}
        r["nothing"] = [score(D, P["blend"], t)[0] for t in range(len(TIMES))]
        r["stocks"] = [int(D["ok"][:, t].sum()) for t in range(len(TIMES))]
        near, side = [], []
        for t in range(len(TIMES)):
            m = D["ok"][:, t]; y = D["y"][m, t]; n = D["near"][m, t]; g = ~np.isnan(n)
            near.append([float(np.median(np.abs(y[g] - n[g]))), float(np.median(np.abs(y[g])))] if g.sum() > 50 else None)
            rel = y - D["mkt"][t]; p = P["blend"][m, t]
            big = np.abs(p) >= np.quantile(np.abs(p), .8)  # the fifth of stocks it is surest about
            side.append([float(np.mean(np.sign(rel[big]) == np.sign(p[big]))), float(np.mean(rel[big] * np.sign(p[big]))), float(D["half"][m, t][big].mean())])
        r["near_vs_now_median"], r["surest_fifth_right_gain_halfspread"] = near, side
        out[d] = r
    json.dump(out, open(f"{ROOT}/study/final.json", "w"), indent=1)
    ok = [d for d in out if out[d]]
    for k in ("blend", "trees", "rule"):
        a = np.array([out[d][k] for d in ok]); b = np.array([out[d]["nothing"] for d in ok])
        print(k, (100 * (1 - a.mean(0) / b.mean(0))).round(1), "days won 330 s", (a[:, 10] < b[:, 10]).sum(), "570 s", (a[:, 18] < b[:, 18]).sum(), "of", len(ok))
    s = np.array([out[d]["surest_fifth_right_gain_halfspread"] for d in ok]).mean(0)
    print("surest fifth: right side, average move its way, half spread (0.01%)\n", s[[0, 6, 10, 14, 18]].round(2))
