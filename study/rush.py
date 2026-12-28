"""The last minute before 3:58, when NASDAQ stops taking limit orders for the auction: leftover and paired shares (millions)
and the middle stock's miss of the exchange's own guess, on the held-out days. A description, made after scoring."""
from common import *
import warnings; warnings.filterwarnings("ignore")
from concurrent.futures import ProcessPoolExecutor


def rush(d):
    D = Day(d); u = D.use; c = D.close[u][:, None]
    im, pa = np.nansum(np.abs(D.a["imb"][u]), 0) / 1e6, np.nansum(D.a["paired"][u], 0) / 1e6
    n = D.a["near"][u]; e = np.nanmedian(np.abs(1e4 * np.log(np.where(n > 0, n, np.nan) / c)), 0)
    return d, [(k * 5, round(im[k], 1), round(pa[k], 1), round(e[k], 1)) for k in (61, 85, 90, 97, 114)], round(100 * (1 - im[97] / im[90]))


if __name__ == "__main__":
    with ProcessPoolExecutor(3) as p:
        for d, r, cut in p.map(rush, FINAL):
            print(d, "| second, leftover, paired, guess miss:", *r, f"| leftover fell {cut}% from 3:57:30 to 3:58:05")
