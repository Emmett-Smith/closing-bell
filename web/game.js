// Call the close: real auctions from the six held-out days, with the names taken off. You see the last few minutes up to
// 3:59:30, the shares still without a partner, and the price to buy or sell. Then the auction runs.
(function () {
  const $ = (id) => document.getElementById(id),
    G = window.GAME;
  if (!G || !$("game")) return;
  const N = 10,
    CUT = G.cut, // steps of 5 seconds you may see
    NS = "http://www.w3.org/2000/svg",
    still = matchMedia("(prefers-reduced-motion: reduce)").matches,
    usd = (v) => (v < 0 ? "−$" : "$") + Math.abs(v).toFixed(Math.abs(v) < 9.95 ? 1 : 0),
    el = (p, t, a, x) => {
      const e = document.createElementNS(NS, t);
      for (const k in a) e.setAttribute(k, a[k]);
      if (x !== undefined) e.textContent = x;
      p.append(e);
      return e;
    };
  let deck, k, you, model, done, cur, fig, line, dot, X, Y, L;
  function start() {
    deck = G.rounds
      .map((r) => [Math.random(), r])
      .sort((a, b) => a[0] - b[0])
      .slice(0, N)
      .map((x) => x[1]);
    k = done = 0;
    you = { right: 0, cash: 0 };
    model = { right: 0, cash: 0 };
    next();
  }
  function next() {
    cur = deck[k];
    $("ground").textContent = `Auction ${k + 1} of ${N}`;
    paint(CUT);
    const s = Math.round(cur.im * 100),
      side = (v) => Math.max(0, Math.min(100, 50 + v * 50 * 2.5)); // the bar runs from -40% to +40%
    $("gimb").innerHTML = "";
    const bar = document.createElement("i"),
      typ = document.createElement("b");
    bar.style.left = Math.min(50, side(cur.im)) + "%";
    bar.style.width = Math.abs(side(cur.im) - 50) + "%";
    bar.className = s >= 0 ? "buy" : "sell";
    typ.style.left = side(cur.typ) + "%";
    $("gimb").append(bar, typ);
    $("gimbt").textContent = Math.abs(s) < 1 ? "Buyers and sellers match." : `${Math.abs(s)}% of the shares are ${s > 0 ? "buyers with no seller" : "sellers with no buyer"}.`;
    const t = Math.round(cur.typ * 100);
    $("gtyp").textContent = `The mark is today's typical stock: ${Math.abs(t) < 1 ? "matched" : `${Math.abs(t)}% ${t > 0 ? "buyers" : "sellers"}`}.`;
    $("gsay").textContent = "Thirty seconds left. From here to the close, will it beat the average stock?";
    $("gup").disabled = $("gdown").disabled = false;
    $("gnext").hidden = true;
    tally();
  }
  function paint(t) {
    const p = cur.p,
      box = $("gfig"),
      from = p[CUT],
      small = box.clientWidth < 560,
      W = small ? 380 : box.clientWidth,
      H = small ? 260 : 350,
      hi = Math.max(...p, from + cur.h * 1.3),
      lo = Math.min(...p, from - cur.h * 1.3),
      R = small ? 14 : 112;
    L = 14;
    box.innerHTML = "";
    X = (i) => L + ((W - L - R) * i) / (p.length - 1);
    Y = (v) => 16 + ((hi - v) / (hi - lo)) * (H - 58);
    const E = X(p.length - 1);
    fig = el(box, "svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Price against the average stock from 3:58 on" });
    el(fig, "rect", { x: X(CUT), y: 4, width: E - X(CUT), height: H - 30, class: "later" });
    el(fig, "rect", { x: X(CUT), y: Y(from + cur.h), width: E - X(CUT), height: Y(from - cur.h) - Y(from + cur.h), class: "gap" });
    el(fig, "line", { x1: X(CUT), x2: E, y1: Y(from), y2: Y(from), class: "from" });
    if (!small) {
      const mid = Y(from - cur.h) - Y(from + cur.h) < 22 ? 10 : 0;
      el(fig, "text", { x: E + 10, y: Y(from + cur.h) + 5 - mid, class: "ax" }, "Buy here now");
      el(fig, "text", { x: E + 10, y: Y(from - cur.h) + 5 + mid, class: "ax" }, "Sell here now");
    }
    el(fig, "text", { x: L, y: H - 6, class: "ax" }, "3:58");
    el(fig, "text", { x: X(CUT), y: H - 6, class: "ax", "text-anchor": "middle" }, "3:59:30");
    el(fig, "text", { x: E, y: H - 6, class: "ax", "text-anchor": small ? "end" : "middle" }, "Close");
    line = el(fig, "path", { class: "gline" });
    dot = el(fig, "circle", { r: 7, class: "gdot" });
    draw(t);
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
    for (const [n, w] of [["gyou", you], ["gmodel", model]]) {
      $(n).textContent = done ? `${w.right} of ${done} right` : "–";
      $(n + "c").textContent = done ? `${usd(w.cash / done)} a trade per $10,000` : "";
    }
  }
  function call(up) {
    if ($("gup").disabled) return;
    $("gup").disabled = $("gdown").disabled = true;
    const p = cur.p,
      y = p[p.length - 1] - p[CUT],
      rose = y > 0,
      m = cur.m > 0;
    const end = () => {
      done++;
      for (const [w, g] of [[you, up], [model, m]]) {
        w.right += g === rose;
        w.cash += (g ? y : -y) - cur.h; // paid the gap to get in, got out in the auction
      }
      $("gsay").textContent = `${up === rose ? "Yes." : "No."} It ${rose ? "beat" : "lagged"} the average stock by ${usd(Math.abs(y))} per $10,000. Getting in costs ${usd(cur.h)}. The model said ${m ? "up" : "down"}.`;
      tally();
      $("gnext").hidden = false;
      $("gnext").textContent = k === N - 1 ? "Play again" : "Next auction";
      $("gnext").focus({ preventScroll: true });
      if (k === N - 1) $("ground").textContent = `Final: you ${you.right}, model ${model.right}`;
    };
    const last = p.length - 1;
    if (still) return draw(last), end();
    let t0;
    (function go(now) {
      t0 = t0 || now;
      const u = Math.min(1, now ? (now - t0) / 1400 : 0);
      draw(CUT + (last - CUT) * u);
      u < 1 ? requestAnimationFrame(go) : end();
    })();
  }
  $("gup").onclick = () => call(true);
  $("gdown").onclick = () => call(false);
  $("gnext").onclick = () => (++k < N ? next() : start());
  let w = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === w) return;
    w = innerWidth;
    paint($("gup").disabled ? cur.p.length - 1 : CUT);
  });
  start();
})();
