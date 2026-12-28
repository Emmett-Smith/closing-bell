"""Build days only: is the average of the trees and the straight-line rule better than either? Several tree sizes."""
from model import *
import warnings; warnings.filterwarnings("ignore")
Ds = [load(d) for d in BUILD]
grid = [(150, 5, .05, 400), (80, 3, .05, 1000), (150, 3, .05, 1500), (60, 4, .05, 2000), (40, 5, .05, 3000)]
out = {}
for i, D in enumerate(Ds):
    T = [E for j, E in enumerate(Ds) if j != i]
    L = linpred(D, linfit(T))
    base = [score(D, L, t)[0] for t in range(len(TIMES))]
    out.setdefault("rule", []).append([score(D, L, t)[1] for t in range(len(TIMES))])
    out.setdefault("nothing", []).append(base)
    X, y = map(np.concatenate, zip(*[rows(E) for E in T]))
    for g in grid:
        train(X, y, f"{ROOT}/data/tmp/b", *g)
        G = gpred(D, f"{ROOT}/data/tmp/b")
        out.setdefault(f"trees {g}", []).append([score(D, G, t)[1] for t in range(len(TIMES))])
        out.setdefault(f"half {g}", []).append([score(D, (G + L) / 2, t)[1] for t in range(len(TIMES))])
out = {k: np.array(v) for k, v in out.items()}
b = out.pop("nothing")
S = [0, 3, 6, 8, 10, 12, 14, 16, 18]
print("% smaller miss than doing nothing, at seconds", [int(TIMES[t]) for t in S], "then the mean of all, then days won at 330 s and 570 s")
for k, v in out.items():
    p = 100 * (1 - v.mean(0) / b.mean(0))
    print(f"{k:26s}", " ".join(f"{p[t]:5.1f}" for t in S), f"| {p.mean():.2f} | {(v[:,10]<b[:,10]).sum()} {(v[:,18]<b[:,18]).sum()} of {len(v)}")
