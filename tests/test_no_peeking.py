"""Scramble everything after a moment and check that no feature at or before that moment changes.
usage: python tests/test_no_peeking.py [DAY]   (needs that day in raw/)"""
import sys, os, warnings
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "study"))
from model import *
warnings.filterwarnings("ignore")

D = Day(sys.argv[1] if len(sys.argv) > 1 else "2019-12-30")
A = features(D)
rng = np.random.default_rng(0)
for t in (0, 9, 18):
    k = TIMES[t] // 5
    E = Day.__new__(Day); E.__dict__.update(D.__dict__)
    E.q = {n: v.copy() for n, v in D.q.items()}
    E.a = {n: v.copy() for n, v in D.a.items()}
    E.fund = {n: v.copy() for n, v in D.fund.items()}
    for v in E.q.values(): v[:, D.P + k + 1:] *= rng.uniform(0.5, 2, v[:, D.P + k + 1:].shape)
    for v in E.a.values(): v[:, k + 1:] *= rng.uniform(-2, 2, v[:, k + 1:].shape)
    for v in E.fund.values(): v[D.P + k + 1:] *= 3
    E.mid = (E.q["bid"] + E.q["ask"]) / 2
    E.spread = 1e4 * (E.q["ask"] - E.q["bid"]) / E.mid
    E.close = D.close * rng.uniform(0.9, 1.1, D.close.shape)  # the answer itself
    B = features(E)
    assert np.array_equal(A["X"][:, : t + 1], B["X"][:, : t + 1]), f"peeks past {TIMES[t]} s"
    assert t == 18 or not np.array_equal(A["X"][:, t + 1], B["X"][:, t + 1])
    print(f"{TIMES[t]:3d} s after 3:50: features identical with the future scrambled")
