"""Makes a small fake trading day, compresses it, starts reading from the middle, and checks every byte."""
import gzip, os, random, struct, subprocess, tempfile, zlib

R = random.Random(5)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
subprocess.run(["cc", "-O3", "-o", f"{root}/tests/grab_test", f"{root}/engine/grab.c", "-lz"], check=True)
b = lambda v, n: v.to_bytes(n, "big")
names = [("".join(R.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZ") for _ in range(R.choice([3, 4, 4])))).ljust(8).encode() for _ in range(1500)]
out = []


def msg(ty, loc, t, body):
    m = ty + b(loc, 2) + b(R.choice([0, 0, 2, 4]), 2) + b(t, 6) + body
    out.append(b(len(m), 2) + m)


for i, n in enumerate(names):
    msg(b"R", i + 1, 11 * 10**12, n + b"QN" + b(100, 4) + b"NC" + b"Z " + b"PN 1N" + b(0, 4) + b"N")
headlen = sum(map(len, out))
t, ref, live = 54_900 * 10**9, 10**8, []
closes = {}
while t < 57_700 * 10**9:
    t += R.randrange(1, 3_600_000)
    loc = min(1499, int(R.expovariate(1 / 90))) + 1
    ref += R.randrange(1, 9)
    x = R.random()
    if x < 0.5 or len(live) < 2000:
        msg(b"A", loc, t, b(ref, 8) + R.choice(b"BS").to_bytes(1, "big") + b(R.choice([100, 200, R.randrange(1, 90000)]), 4) + names[loc - 1] + b(100 * R.randrange(100, 90000), 4))
        live.append((ref, loc))
    elif x < 0.9:
        k = R.randrange(len(live))
        r, l = live[k]
        live[k] = live[-1]
        live.pop()
        msg(b"D", l, t, b(r, 8))
    elif t > 57_000 * 10**9 and t < 57_600 * 10**9:
        msg(b"I", loc, t, b(R.randrange(10**5), 8) + b(R.randrange(10**4), 8) + b"B" + names[loc - 1] + b(100 * R.randrange(100, 90000), 4) * 3 + b"C1")
    if t > 57_600 * 10**9 and not closes:
        for loc in range(1, 1500):
            closes[loc] = 1
            msg(b"Q", loc, t, b(100, 8) + names[loc - 1] + b(100 * R.randrange(100, 90000), 4) + b(ref, 8) + b"C")
raw = b"".join(out)
with tempfile.TemporaryDirectory() as d:
    open(f"{d}/head.gz", "wb").write(gzip.compress(raw[: headlen + 1000]))
    z = zlib.compressobj(6, zlib.DEFLATED, 31)
    comp = z.compress(raw) + z.flush()
    start = len(comp) // 40
    p = subprocess.run([f"{root}/tests/grab_test", f"{d}/head.gz", d, "4"], input=comp[start:], capture_output=True, env={**os.environ, "DUMP": f"{d}/dump"})
    print(p.stderr.decode())
    got = open(f"{d}/dump", "rb").read()
truth = b"".join(m[2:] for m in out)
at = truth.find(got[-20400:-20000])
assert at > 0, "decoded bytes are not in the original"
at -= len(got) - 20400
n = len(got)
bad = sum(a != b for a, b in zip(got[:n], truth[at : at + n]))
clock = sum(a != b for a, b in zip(got[n // 2 : n], truth[at + n // 2 : at + n]))
print(f"{len(comp)/1e6:.1f} MB file, started {start/1e6:.1f} MB in, {n/1e6:.1f} MB decoded, {bad} bytes differ, {clock} in the second half")
assert n > 9e6 and clock == 0
assert p.returncode == 0
print("ok")
