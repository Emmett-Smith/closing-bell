// The results half of the page. Numbers come from results.js, written by study/export.py.
(function () {
  const R = RESULTS,
    DAYS6 = Object.keys(R.gain),
    NS = "http://www.w3.org/2000/svg",
    $ = (id) => document.getElementById(id),
    mean = (a) => a.reduce((x, y) => x + y, 0) / a.length,
    yr = (d) => (d < "2026" ? "y25" : "y26"),
    nice = (d) => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    clock = (s) => `3:${50 + Math.floor(s / 60)}${s % 60 ? ":" + String(s % 60).padStart(2, "0") : ""}`,
    usd = (v, d = 1) => (v < -0.05 ? "−" : "") + "$" + Math.abs(v).toFixed(d);
  const el = (p, t, a, x) => {
    const e = document.createElementNS(NS, t);
    for (const k in a) e.setAttribute(k, a[k]);
    if (x !== undefined) e.textContent = x;
    p.append(e);
    return e;
  };
  const tip = document.createElement("div");
  tip.id = "tip";
  tip.hidden = true;
  document.body.append(tip);
  const say = (text, x, y) => {
    tip.textContent = text;
    tip.hidden = false;
    tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, x - tip.offsetWidth / 2)) + "px";
    tip.style.top = y + scrollY - 12 + "px";
  };
  const hover = (e, text) => {
    e.setAttribute("tabindex", 0);
    e.setAttribute("role", "img");
    e.setAttribute("aria-label", text);
    const on = () => {
      const r = e.getBoundingClientRect();
      say(text, r.left + r.width / 2, r.top);
    };
    e.addEventListener("pointerenter", on);
    e.addEventListener("focus", on);
    for (const k of ["pointerleave", "blur"]) e.addEventListener(k, () => (tip.hidden = true));
  };
  const box = (id, h, hs) => {
    const b = $(id),
      small = b.clientWidth < 620;
    b.innerHTML = "";
    const W = small ? 380 : 940,
      H = small ? hs : h;
    return { small, W, H, s: el(b, "svg", { viewBox: `0 0 ${W} ${H}`, role: "group" }) };
  };
  // a time chart with a crosshair that reads every line
  function times({ s, W, H, small }, o) {
    const ts = o.ts || R.times,
      t1 = ts[ts.length - 1];
    const L = 46,
      E = W - (small ? 12 : 150),
      T = 14,
      B = H - 34,
      X = (t) => L + ((t - o.t0) / (t1 - o.t0)) * (E - L),
      Y = (v) => T + ((o.hi - v) / (o.hi - o.lo)) * (B - T);
    for (const v of o.ticks) {
      el(s, "line", { x1: L, x2: E, y1: Y(v), y2: Y(v), class: v ? "grid" : "zero" });
      el(s, "text", { x: L - 8, y: Y(v) + 5, class: "ax", "text-anchor": "end" }, o.fmt(v));
    }
    for (const t of o.at) if (!(small && t !== t1 && X(t1) - X(t) < 70 && o.at.includes(t1))) el(s, "text", { x: X(t), y: H - 8, class: "ax", "text-anchor": t === t1 ? "end" : "middle" }, clock(t));
    for (const l of o.lines) {
      let on = false;
      const d = ts
        .map((t, i) => {
          const v = l.v[i];
          if (t < o.t0 || v == null) return "";
          const c = (on ? "L" : "M") + X(t).toFixed(1) + " " + Y(v).toFixed(1);
          on = true;
          return c;
        })
        .join("");
      el(s, "path", { d, class: l.cls });
      if (l.name) {
        const last = l.v[l.v.length - 1];
        el(s, "circle", { cx: X(t1), cy: Y(last), r: 5, class: l.cls + " end" });
        if (!small) el(s, "text", { x: E + 12, y: Y(last) + 5 + (l.dy || 0), class: "lab" }, l.name);
      }
    }
    if (o.mark) {
      el(s, "line", { x1: X(o.mark[0]), x2: X(o.mark[0]), y1: T, y2: B, class: "ideal" });
      el(s, "text", { x: X(o.mark[0]) + 8, y: T + 14, class: "lab halo" }, small ? o.mark[2] : o.mark[1]);
    }
    const cross = el(s, "line", { y1: T, y2: B, class: "cross", visibility: "hidden" }),
      hit = el(s, "rect", { x: L, y: T, width: E - L, height: B - T, fill: "transparent", tabindex: 0, role: "img", "aria-label": o.alt });
    let i = ts.length - 1;
    const read = () => {
      cross.setAttribute("x1", X(ts[i]));
      cross.setAttribute("x2", X(ts[i]));
      cross.setAttribute("visibility", "visible");
      const r = s.getBoundingClientRect();
      say(`${clock(ts[i])}  ${o.lines.filter((l) => l.name && l.v[i] != null).map((l) => `${l.name}: ${o.fmt2(l.v[i])}`).join(" · ")}`, r.left + (X(ts[i]) * r.width) / W, r.top + 8);
    };
    const off = () => {
      tip.hidden = true;
      cross.setAttribute("visibility", "hidden");
    };
    const first = ts.findIndex((t) => t >= o.t0);
    hit.addEventListener("pointermove", (e) => {
      const r = s.getBoundingClientRect(),
        t = o.t0 + (((e.clientX - r.left) * W) / r.width - L) / (E - L) * (t1 - o.t0);
      i = Math.max(first, Math.min(ts.length - 1, Math.round((t - ts[0]) / (ts[1] - ts[0]))));
      read();
    });
    hit.addEventListener("focus", read);
    hit.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) (i = Math.max(first, Math.min(ts.length - 1, i + d))), read(), e.preventDefault();
    });
    for (const k of ["pointerleave", "blur"]) hit.addEventListener(k, off);
  }
  const avg = (m, ds) => R.times.map((_, i) => mean(ds.map((d) => m[d][i])));
  function gain() {
    const D25 = DAYS6.filter((d) => d < "2026"),
      D26 = DAYS6.filter((d) => d > "2026");
    times(box("c1", 380, 300), {
      t0: 30, lo: -3, hi: 20, ticks: [0, 5, 10, 15, 20], at: [30, 120, 240, 360, 480, 570],
      fmt: (v) => v + "%", fmt2: (v) => v.toFixed(1).replace("-", "−") + "% closer", alt: "How much closer the forecast gets than today's price, by time. Use the arrow keys to read values.",
      lines: [
        ...DAYS6.map((d) => ({ v: R.gain[d], cls: "thin " + yr(d) })),
        { v: avg(R.gain, D25), cls: "thick y25", name: "December 2025" },
        { v: avg(R.gain, D26), cls: "thick y26", name: "May, June 2026" },
      ],
    });
  }
  function near() {
    times(box("c2", 340, 280), {
      ts: R.fine[0].map((_, i) => 305 + 5 * i), t0: 305, lo: 0, hi: 95, ticks: [0, 20, 40, 60, 80], at: [305, 360, 420, 480, 540],
      mark: [480, "3:58, last limit orders", "Last limit orders"],
      fmt: (v) => "$" + v, fmt2: (v) => "$" + v.toFixed(1), alt: "Typical miss of the exchange's guess and of the current price. Use the arrow keys to read values.",
      lines: [
        { v: R.fine[0], cls: "thick ex", name: "Exchange's guess", dy: 12 },
        { v: R.fine[1], cls: "thick now", name: "Price right now", dy: -10 },
      ],
    });
  }
  function calib() {
    const { s, W, H, small } = box("c3", 440, 350),
      L = 52,
      E = W - (small ? 12 : 150),
      T = 12,
      B = H - 52,
      M = 12,
      X = (v) => L + ((v + M) / (2 * M)) * (E - L),
      Y = (v) => T + ((M - v) / (2 * M)) * (B - T);
    for (const v of [-10, -5, 0, 5, 10]) {
      el(s, "line", { x1: L, x2: E, y1: Y(v), y2: Y(v), class: v ? "grid" : "zero" });
      el(s, "text", { x: L - 8, y: Y(v) + 5, class: "ax", "text-anchor": "end" }, usd(v, 0));
      el(s, "text", { x: X(v), y: B + 20, class: "ax", "text-anchor": "middle" }, usd(v, 0));
    }
    el(s, "line", { x1: X(-M), y1: Y(-M), x2: X(M), y2: Y(M), class: "ideal" });
    if (!small) el(s, "text", { x: E + 10, y: Y(M) + 12, class: "ax" }, "a perfect forecast");
    el(s, "text", { x: (L + E) / 2, y: H - 6, class: "ax", "text-anchor": "middle" }, "What the forecast said, per $10,000");
    for (const d of DAYS6) for (const [p, y] of R.deciles[d]) if (Math.abs(y) < M && Math.abs(p) < M) el(s, "circle", { cx: X(p), cy: Y(y), r: 3.5, class: "small" });
    for (let j = 0; j < 10; j++) {
      const p = mean(DAYS6.map((d) => R.deciles[d][j][0])),
        y = mean(DAYS6.map((d) => R.deciles[d][j][1]));
      hover(el(s, "circle", { cx: X(p), cy: Y(y), r: 8, class: "big" }), `Said ${usd(p)}, happened ${usd(y)}`);
    }
  }
  function money() {
    const { s, W, H, small } = box("c4", 330, 330),
      rows = [
        ["Move to the close, the way it said", (r) => r.all_move],
        ["After paying the gap to get in", (r) => r.trade0[0]],
        ["After fees too", (r) => r.trade0[1]],
      ],
      L = small ? 14 : 300,
      E = W - 20,
      X = (v) => L + ((v + 5) / 17) * (E - L),
      T = small ? 40 : 34,
      G = small ? 88 : 88;
    for (const v of [-5, 0, 5, 10]) {
      el(s, "line", { x1: X(v), x2: X(v), y1: 6, y2: H - 30, class: v ? "grid" : "zero" });
      el(s, "text", { x: X(v), y: H - 8, class: "ax", "text-anchor": v === -5 && small ? "start" : "middle" }, usd(v, 0));
    }
    rows.forEach(([name, f], i) => {
      const y = T + i * G + (small ? 14 : 10),
        m = mean(DAYS6.map((d) => f(R.trade[d])));
      el(s, "text", small ? { x: L, y: y - 20, class: "lab halo" } : { x: L - 24, y: y + 5, class: "lab", "text-anchor": "end" }, name);
      el(s, "rect", { x: Math.min(X(0), X(m)), y: y - 5, width: Math.abs(X(m) - X(0)), height: 10, class: "bar" });
      const up = {};
      for (const d of DAYS6) {
        const v = f(R.trade[d]),
          q = Math.round(v * 1.6);
        up[q] = (up[q] || 0) + 1;
        hover(el(s, "circle", { cx: X(v), cy: y + (up[q] - 1) * 13, r: 6, class: "day " + yr(d) }), `${nice(d)}: ${usd(v)} per $10,000`);
      }
      el(s, "text", { x: X(m), y: y + 34, class: "val halo", "text-anchor": "middle" }, "average " + usd(m));
    });
  }
  const all = () => (gain(), near(), calib(), money());
  let w = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth !== w) (w = innerWidth), all();
  });
  all();
  // the same numbers as a table
  const t = $("table");
  t.innerHTML =
    "<thead><tr><th>Day</th><th>Closer at 3:55:30</th><th>Closer at 3:59:30</th><th>Right side at 3:59:30</th><th>Trade, after gap</th><th>After fees</th></tr></thead><tbody>" +
    DAYS6.map((d) => {
      const r = R.trade[d],
        p = (v) => v.toFixed(1).replace("-", "−") + "%";
      return `<tr><th>${nice(d)}</th><td>${p(R.gain[d][10])}</td><td>${p(R.gain[d][18])}</td><td>${(r.right * 100).toFixed(0)}%</td><td>${usd(r.trade0[0])}</td><td>${usd(r.trade0[1])}</td></tr>`;
    }).join("") +
    "</tbody>";
})();
