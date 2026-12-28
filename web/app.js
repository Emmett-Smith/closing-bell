(function () {
  const $ = (id) => document.getElementById(id),
    still = matchMedia("(prefers-reduced-motion: reduce)").matches,
    Q = new URLSearchParams(location.search),
    DAYLIST = ["2025-12-16", "2025-12-17", "2025-12-18", "2026-05-15", "2026-05-18", "2026-06-12"];
  const scene = new BellScene($("gl"));
  let D,
    at = 0, // seconds after 3:50
    playing = !still,
    who = "now",
    speed = 26,
    hold = 0;
  function unpack(b) {
    const s = atob(b),
      a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    const v = new Int16Array(a.buffer),
      f = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) f[i] = v[i] === -32768 ? NaN : v[i] / 10;
    return f;
  }
  // each day is about 850 KB, so it loads when picked
  function open(day, then) {
    const d = (window.DAYS || {})[day];
    if (!d) {
      const s = document.createElement("script");
      s.src = `days/${day}.js`;
      s.onload = () => open(day, then);
      s.onerror = () => ($("what").textContent = "That day did not load. Try another.");
      return document.head.append(s);
    }
    D = d.un || (d.un = { ...d, now: unpack(d.now), near: unpack(d.near), model: unpack(d.model) });
    scene.load(D.size);
    buf = new Float32Array(D.n);
    // average miss at each step, for the curve on the ticket
    if (!D.miss) {
      D.miss = {};
      for (const k of ["now", "near", "model"]) {
        D.miss[k] = [];
        for (let t = 0; t < D.steps; t++) {
          let s = 0,
            n = 0;
          for (let i = 0; i < D.n; i++) {
            const v = D[k][i * D.steps + t];
            if (!isNaN(v)) (s += Math.abs(v)), n++;
          }
          D.miss[k].push(n > D.n / 2 ? s / n : NaN);
        }
        D.miss[k].push(0); // the bell
      }
    }
    labels();
    show();
    scene.jump();
    then && then();
  }
  let buf;
  const END = 600,
    LAND = 606; // the auction itself takes a moment after 4:00
  function show() {
    if (!D) return;
    const S = D.steps,
      t = Math.min(at, END) / 5,
      a = Math.floor(t),
      b = Math.min(S - 1, a + 1),
      f = t - a,
      X = D[who],
      over = at > END + 0.6;
    for (let i = 0; i < D.n; i++) {
      const p = X[i * S + a],
        q = X[i * S + b];
      buf[i] = over ? 0 : isNaN(p) ? NaN : isNaN(q) ? p : p + (q - p) * f;
    }
    scene.set(buf);
    const sec = 57000 + Math.min(at, END),
      h = Math.floor(sec / 3600) - 12,
      m = Math.floor((sec % 3600) / 60),
      s = Math.floor(sec % 60);
    $("clock").textContent = `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    const v = over ? 0 : D.miss[who][a];
    $("miss").textContent = isNaN(v) ? "–" : over ? "$0" : `$${v.toFixed(v < 10 ? 1 : 0)}`;
    $("what").textContent = over
      ? "Every stock is on its closing price"
      : isNaN(v)
        ? "The exchange says nothing about price until 3:55"
        : who === "now"
          ? "average miss per $10,000"
          : `average miss per $10,000. Price right now: $${D.miss.now[a].toFixed(D.miss.now[a] < 10 ? 1 : 0)}`;
    $("scrub").value = Math.min(at, LAND);
    curve();
  }
  // the ticket's little chart: how the miss shrinks
  const K = $("curve").getContext("2d");
  function curve() {
    const c = $("curve"),
      W = c.width,
      H = c.height,
      top = Math.max(...D.miss.near.filter((x) => !isNaN(x))),
      X = (i) => 4 + ((W - 8) * i) / D.steps,
      Y = (v) => H - 6 - (H - 12) * Math.sqrt(v / top); // square root, so the big early misses and the small late ones both fit
    K.clearRect(0, 0, W, H);
    for (const k of ["now", "near", "model"]) {
      K.beginPath();
      let on = false;
      D.miss[k].forEach((v, i) => {
        if (isNaN(v)) return;
        on ? K.lineTo(X(i), Y(v)) : K.moveTo(X(i), Y(v));
        on = true;
      });
      K.strokeStyle = k === who ? "#12342c" : "#12342c55";
      K.lineWidth = k === who ? 5 : 2.5;
      K.lineJoin = "round";
      K.stroke();
    }
    const v = at > END + 0.6 ? 0 : D.miss[who][Math.floor(Math.min(at, END) / 5)];
    if (!isNaN(v)) {
      K.beginPath();
      K.arc(X(Math.min(at, LAND) / 5), Y(v), 9, 0, 7);
      K.fillStyle = "#12342c";
      K.fill();
    }
  }
  const tags = [];
  function labels() {
    $("tags").innerHTML = "";
    tags.length = 0;
    D.top.slice(0, 9).forEach((n) => {
      const e = document.createElement("span");
      e.textContent = n;
      $("tags").append(e);
      tags.push(e);
    });
  }
  function place() {
    const used = [];
    tags.forEach((e, i) => {
      const p = scene.at[i],
        [x, y] = scene.screen(p.x, scene.h[i] + (scene.h[i] < 0 ? -1.6 : 1.9) * p.r, p.z);
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      const clash = used.some(([a, b]) => Math.abs(a - x) < 46 && Math.abs(b - y) < 17);
      e.style.opacity = clash ? 0 : 1; // bigger names keep their label when two would overlap
      if (!clash) used.push([x, y]);
    });
  }
  // the bell: struck metal is a handful of pure tones that do not line up, each fading at its own speed
  let audio;
  function bell() {
    scene.glow = 1;
    if (!$("sound").checked) return;
    audio = audio || new AudioContext();
    const t0 = audio.currentTime;
    for (let hit = 0; hit < 3; hit++)
      [0.56, 0.92, 1.19, 1.71, 2, 2.74, 3, 3.76, 4.07].forEach((r, i) => {
        const o = audio.createOscillator(),
          g = audio.createGain(),
          t = t0 + hit * 0.42;
        o.frequency.value = 620 * r;
        g.gain.setValueAtTime(0.09 / (1 + i * 0.5), t);
        g.gain.exponentialRampToValueAtTime(1e-4, t + 2.6 / (1 + i * 0.45));
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + 3);
      });
  }
  function play(v) {
    if (v && at >= LAND) at = 0;
    playing = v;
    $("play").textContent = v ? "Pause" : at >= LAND ? "Again" : "Play";
  }
  $("play").onclick = () => play(!playing);
  $("scrub").oninput = (e) => {
    play(false);
    at = +e.target.value;
    $("play").textContent = at >= LAND ? "Again" : "Play";
    show();
  };
  $("who").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    who = b.dataset.v;
    for (const x of $("who").children) x.setAttribute("aria-pressed", x === b);
    if (who === "near" && at < 305) at = 305;
    show();
  };
  for (const d of DAYLIST) {
    const n = new Date(d + "T12:00");
    $("day").add(new Option(n.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), d));
  }
  $("day").onchange = (e) =>
    open(e.target.value, () => {
      at = who === "near" ? 305 : 0;
      play(true);
    });
  addEventListener("resize", () => scene.size());
  $("day").value = DAYLIST.includes(Q.get("day")) ? Q.get("day") : DAYLIST[0];
  open($("day").value);
  play(playing);
  let last = performance.now();
  function step(dt) {
    if (!D) return;
    if (playing) {
      const was = at,
        slow = at > 540 && at < END ? 0.55 : 1; // the last minute is where it happens
      at = Math.min(LAND, at + dt * (at >= END ? 4 : speed * slow));
      if (was < END && at >= END) bell();
      show();
      if (at >= LAND) {
        hold += dt;
        if (hold > 5 && !still) {
          hold = 0;
          at = who === "near" ? 305 : 0;
        }
      }
    }
    scene.draw(dt, playing && !still ? 0.045 : 0);
    place();
  }
  let auto = true;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (auto && scrollY < innerHeight) step(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.BELL = {
    scene,
    seek(t, w) {
      auto = false;
      at = t;
      if (!D) return;
      if (w) $("who").querySelector(`[data-v=${w}]`).click(), (at = t);
      show();
      scene.jump();
      scene.draw(0, 0);
      place();
    },
    go(v) {
      auto = v;
    },
    step,
    get at() {
      return at;
    },
  };
})();
