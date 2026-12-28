"""Leave one day out on the build days. usage: dev.py [trees depth rate leaf]"""
from model import *
import warnings; warnings.filterwarnings("ignore")
kw = dict(zip(("trees", "depth", "rate", "leaf"), map(float, sys.argv[1:])))
kw = {k: int(v) if k != "rate" else v for k, v in kw.items()}
days = [d for d in BUILD if os.path.exists(f"{ROOT}/raw/{d}/ok")]
Ds = [load(d) for d in days]
os.makedirs(f"{ROOT}/data/tmp", exist_ok=True)
R = []
for i, D in enumerate(Ds):
    T = [E for j, E in enumerate(Ds) if j != i]
    X, y = map(np.concatenate, zip(*[rows(E) for E in T]))
    train(X, y, f"{ROOT}/data/tmp/m", **kw)
    g, l = gpred(D, f"{ROOT}/data/tmp/m"), linpred(D, linfit(T))
    r = [[*score(D, g, t)[:2], score(D, l, t)[1]] for t in range(len(TIMES))]
    R.append(r)
    r = np.array(r)
    y = (D["y"] - D["mkt"])
    c = lambda p, t: np.corrcoef(p[D["ok"][:, t], t], np.clip(y[D["ok"][:, t], t], -60, 60))[0, 1]
    print(days[i], int(D["ok"][:, 0].sum()), "| nothing/model/rule at 30s", r[0].round(2), "240s", r[7].round(2), "330s", r[10].round(2), "570s", r[-1].round(2), "| corr model/rule", " ".join(f"{c(g,t):.2f}/{c(l,t):.2f}" for t in (0, 7, 10, 18)), flush=True)
R = np.array(R)
print("average over days, % better than doing nothing: model", (100 * (1 - R[..., 1].mean(0) / R[..., 0].mean(0))).round(1))
print("rule", (100 * (1 - R[..., 2].mean(0) / R[..., 0].mean(0))).round(1))
