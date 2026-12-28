// Call the close: real auctions the model never trained on, with the names taken off. You see what everyone could see at
// 3:55:30 and say whether the stock will beat the average stock from there to the bell.
(function () {
  const $ = (id) => document.getElementById(id),
    G = window.GAME;
  if (!G || !$("game")) return;
  const N = 10,
    NS = "http://www.w3.org/2000/svg",
    still = matchMedia("(prefers-reduced-motion: reduce)").matches,
    el = (p, t, a, x) => {
      const e = document.createElementNS(NS, t);
      for (const k in a) e.setAttribute(k, a[k]);
      if (x !== undefined) e.textContent = x;
      p.append(e);
      return e;
    };
  let deck, k, you, model, flow, cur, busy;
  function start() {
    deck = G.rounds
      .map((r) => [Math.random(), r])
      .sort((a, b) => a[0] - b[0])
      .slice(0, N)
      .map((x) => x[1]);
    k = you = model = flow = 0;
    next();
  }
  const CUT = G.cut; // steps of 5 seconds you may see
  let fig, line, dot, W, H, X, Y;
  function next() {
    cur = deck[k];
    busy = false;
    $("ground").textContent = `Auction ${k + 1} of ${N}`;
    const p = cur.p,
      seen = p.slice(0, CUT + 1),
      box = $("gfig"),
      top = Math.max(12, ...p.map(Math.abs)) * 1.12;
    box.innerHTML = "";
    W = box.clientWidth < 560 ? 400 : 860;
    H = box.clientWidth < 560 ? 250 : 300;
    X = (i) => 46 + ((W - 60) * i) / (p.length - 1);
    Y = (v) => H / 2 - ((H / 2 - 22) * v) / top;
    fig = el(box, "svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Price against the average stock since 3:50" });
    el(fig, "rect", { x: X(CUT), y: 8, width: X(p.length - 1) - X(CUT), height: H - 34, class: "later" });
    el(fig, "line", { x1: 46, x2: W - 14, y1: Y(0), y2: Y(0), class: "zero" });
    el(fig, "text", { x: 0, y: Y(0) + 5, class: "ax" }, "same");
    el(fig, "text", { x: 46, y: H - 4, class: "ax" }, "3:50");
    el(fig, "text", { x: X(CUT), y: H - 4, class: "ax", "text-anchor": "middle" }, "3:55:30");
    el(fig, "text", { x: W - 14, y: H - 4, class: "ax", "text-anchor": "end" }, "Close");
    line = el(fig, "path", { class: "gline" });
    dot = el(fig, "circle", { r: 7, class: "gdot" });
    draw(CUT);
    const s = Math.round(cur.im * 100);
    $("gimb").style.setProperty("--w", Math.min(100, Math.abs(s)) / 2 + "%");
    $("gimb").className = s > 0 ? "buy" : "sell";
    $("gimbt").textContent = Math.abs(s) < 1 ? "Buyers and sellers match" : `${Math.abs(s)}% of the shares are ${s > 0 ? "buyers with no seller" : "sellers with no buyer"}`;
    const e = cur.near;
    $("gnear").textContent = Math.abs(e) < 0.5 ? "right where it is now" : `${e > 0 ? "up" : "down"} $${Math.abs(e).toFixed(e > 9.95 || e < -9.95 ? 0 : 1)} per $10,000`;
    $("gsay").textContent = "From here to the close, will it beat the average stock?";
    $("gup").disabled = $("gdown").disabled = false;
    $("gnext").hidden = true;
    tally();
  }
  function draw(t) {
    const p = cur.p,
      a = Math.floor(t),
      f = t - a,
      v = p[a] + ((p[Math.min(p.length - 1, a + 1)] - p[a]) * f || 0);
    line.setAttribute("d", p.slice(0, a + 1).map((q, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(q).toFixed(1)).join("") + `L${X(t).toFixed(1)} ${Y(v).toFixed(1)}`);
    dot.setAttribute("cx", X(t));
    dot.setAttribute("cy", Y(v));
  }
  function tally() {
    $("gyou").textContent = k + (busy ? 1 : 0) ? `${you} of ${k + (busy ? 1 : 0)}` : "–";
    $("gmodel").textContent = k + (busy ? 1 : 0) ? `${model} of ${k + (busy ? 1 : 0)}` : "–";
  }
  function call(up) {
    if (busy) return;
    $("gup").disabled = $("gdown").disabled = true;
    const p = cur.p,
      from = p[CUT],
      end = p[p.length - 1],
      rose = end > from;
    el(fig, "line", { x1: X(CUT), x2: X(p.length - 1), y1: Y(from), y2: Y(from), class: "from" });
    const done = () => {
      busy = true;
      you += up === rose;
      model += cur.m > 0 === rose;
      const d = Math.abs(end - from);
      $("gsay").textContent = `${up === rose ? "Yes." : "No."} It ${rose ? "beat" : "lagged"} the average stock by $${d.toFixed(d < 10 ? 1 : 0)} per $10,000. The model said ${cur.m > 0 ? "up" : "down"}${cur.m > 0 === rose ? ", right" : ", wrong"}.`;
      tally();
      $("gnext").hidden = false;
      $("gnext").textContent = k === N - 1 ? "Play again" : "Next auction";
      $("gnext").focus({ preventScroll: true });
      if (k === N - 1) $("ground").textContent = `You ${you}, model ${model}`;
    };
    if (still) return draw(p.length - 1), done();
    const t0 = performance.now();
    (function go(now) {
      const u = Math.min(1, (now - t0) / 1500);
      draw(CUT + (p.length - 1 - CUT) * Math.max(0, u));
      u < 1 ? requestAnimationFrame(go) : done();
    })(t0);
  }
  $("gup").onclick = () => call(true);
  $("gdown").onclick = () => call(false);
  $("gnext").onclick = () => (++k < N ? next() : start());
  start();
})();
