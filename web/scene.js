// The floor at the closing price. Every bead is one stock. Its height is how far a forecast sits from the price the stock
// will close at: above the floor it is too high, below it is too low. At the bell every bead is on the floor.
(function (root) {
  const T = THREE,
    C = { back: 0x12342c, floor: 0x23584b, ring: 0x3b6b5e, flat: 0xf3e9cf, up: 0x86b6ff, down: 0xff9a2e },
    TALL = 5.2, // height of the tallest bead
    FULL = 60; // 0.01% at which height starts to flatten out
  const lift = (bp) => TALL * Math.tanh(bp / FULL);
  class Scene {
    constructor(canvas) {
      this.r = new T.WebGLRenderer({ canvas, antialias: true });
      this.r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      this.r.shadowMap.enabled = true;
      this.r.shadowMap.type = T.PCFSoftShadowMap;
      const s = (this.s = new T.Scene());
      s.background = new T.Color(C.back);
      s.fog = new T.Fog(C.back, 34, 72);
      this.cam = new T.PerspectiveCamera(34, 1, 0.1, 200);
      s.add(new T.HemisphereLight(0xfff6e0, 0x35594e, 1.5));
      const sun = new T.DirectionalLight(0xffe7ba, 2.4);
      sun.position.set(-12, 20, 8);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, far: 60 });
      s.add(sun);
      const lamp = new T.DirectionalLight(0xffd9a0, 1.8); // lights the beads under the floor
      lamp.position.set(6, -14, 12);
      s.add(lamp);
      this.floor = new T.Mesh(
        new T.CircleGeometry(12.6, 96),
        new T.MeshStandardMaterial({ color: C.floor, roughness: 0.5, transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false }),
      );
      this.floor.rotation.x = -Math.PI / 2;
      this.floor.receiveShadow = true;
      this.floor.renderOrder = 2;
      s.add(this.floor);
      for (const r of [4.2, 8.4, 12.6]) {
        const g = new T.Mesh(new T.RingGeometry(r - 0.02, r + 0.02, 128), new T.MeshBasicMaterial({ color: C.ring, side: T.DoubleSide }));
        g.rotation.x = -Math.PI / 2;
        g.position.y = 0.01;
        s.add(g);
      }
      this.o = new T.Object3D();
      this.c = new T.Color();
      this.flat = new T.Color(C.flat);
      this.up = new T.Color(C.up);
      this.down = new T.Color(C.down);
      this.v = new T.Vector3();
      this.yaw = 0.35;
      this.pitch = 0.3;
      this.dist = 30;
      this.glow = 0;
      this.drag(canvas);
      this.size();
    }
    load(size) {
      if (this.beads) for (const m of [this.beads, this.pins]) this.s.remove(m), m.geometry.dispose(), m.dispose();
      const n = (this.n = size.length),
        std = (o) => new T.MeshStandardMaterial(o);
      this.beads = new T.InstancedMesh(new T.SphereGeometry(1, 18, 12), std({ roughness: 0.4, emissive: 0x1a1408 }), n);
      this.pins = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 5, 1, true), new T.MeshBasicMaterial({ transparent: true, opacity: 0.7 }), n);
      this.beads.castShadow = true;
      this.beads.frustumCulled = this.pins.frustumCulled = false;
      this.s.add(this.beads, this.pins);
      this.h = new Float32Array(n);
      this.want = new Float32Array(n);
      this.bp = new Float32Array(n);
      // biggest auctions in the middle, spiralling out, each with room for its own size
      this.at = [];
      let area = 0;
      const rad = size.map((x) => 0.075 + 0.36 * x * x),
        total = rad.reduce((a, r) => a + (r + 0.06) ** 2, 0);
      rad.forEach((r, i) => {
        area += (r + 0.06) ** 2 / 2;
        const d = 12.1 * Math.sqrt(area / total),
          a = i * 2.399963;
        area += (r + 0.06) ** 2 / 2;
        this.at.push({ x: d * Math.cos(a), z: d * Math.sin(a), r });
      });
      this.settle();
    }
    settle() {
      const P = this.at;
      for (let it = 0; it < 30; it++)
        for (let i = 0; i < P.length; i++)
          for (let j = i + 1; j < Math.min(P.length, i + 90); j++) {
            const a = P[i],
              b = P[j],
              dx = b.x - a.x,
              dz = b.z - a.z,
              need = a.r + b.r + 0.05,
              d = Math.hypot(dx, dz) || 1e-6;
            if (d < need) {
              const m = (0.5 * (need - d)) / d;
              a.x -= dx * m, a.z -= dz * m, b.x += dx * m, b.z += dz * m;
            }
          }
    }
    drag(el) {
      let p = null;
      el.addEventListener("pointerdown", (e) => {
        p = [e.clientX, e.clientY];
        el.setPointerCapture(e.pointerId);
        this.held = true;
      });
      el.addEventListener("pointermove", (e) => {
        this.mouse = [e.clientX, e.clientY];
        if (!p) return;
        this.yaw -= (e.clientX - p[0]) * 0.005;
        this.pitch = Math.max(-0.25, Math.min(1.45, this.pitch + (e.clientY - p[1]) * 0.004));
        p = [e.clientX, e.clientY];
      });
      for (const k of ["pointerup", "pointercancel"]) el.addEventListener(k, () => ((p = null), (this.held = false)));
      el.addEventListener("pointerleave", () => (this.mouse = null));
      el.addEventListener(
        "wheel",
        (e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          this.dist = Math.max(14, Math.min(60, this.dist * Math.exp(e.deltaY * 0.002)));
        },
        { passive: false },
      );
    }
    size() {
      const c = this.r.domElement,
        w = c.clientWidth,
        h = c.clientHeight;
      this.r.setSize(w, h, false);
      this.cam.aspect = this.wide = w / h;
      this.cam.updateProjectionMatrix();
    }
    // bp[i]: distance from the close, NaN when this forecast does not exist yet
    set(bp) {
      for (let i = 0; i < this.n; i++) {
        this.bp[i] = bp[i];
        this.want[i] = isNaN(bp[i]) ? 0 : lift(bp[i]);
      }
    }
    jump() {
      this.h.set(this.want);
    }
    draw(dt, turn) {
      if (!this.held) this.yaw += dt * turn;
      const k = 1 - Math.exp(-dt * 7),
        { o, c } = this;
      this.glow *= Math.exp(-dt * 1.3);
      for (let i = 0; i < this.n; i++) {
        const p = this.at[i],
          h = (this.h[i] += (this.want[i] - this.h[i]) * k),
          none = isNaN(this.bp[i]);
        o.position.set(p.x, h + (Math.abs(h) < p.r ? p.r * 0.55 : 0), p.z);
        o.scale.setScalar(p.r);
        o.updateMatrix();
        this.beads.setMatrixAt(i, o.matrix);
        const t = Math.min(1, Math.abs(h) / 0.7);
        c.copy(this.flat).lerp(h > 0 ? this.up : this.down, t);
        if (none) c.multiplyScalar(0.35);
        if (this.glow > 0.01) c.lerp(Scene.white, this.glow * 0.7);
        this.beads.setColorAt(i, c);
        o.position.set(p.x, h / 2, p.z);
        o.scale.set(0.014 + p.r * 0.05, Math.max(0.001, Math.abs(h)), 0.014 + p.r * 0.05);
        o.updateMatrix();
        this.pins.setMatrixAt(i, o.matrix);
        this.pins.setColorAt(i, c);
      }
      for (const m of [this.beads, this.pins]) (m.instanceMatrix.needsUpdate = true), (m.instanceColor.needsUpdate = true);
      const d = this.dist * Math.max(1, (this.wide < 1 ? 1.15 : 1.5) / this.wide);
      this.s.fog.near = d + 4; // the fog keeps its distance when a narrow screen pushes the camera back
      this.s.fog.far = d + 42;
      this.cam.position.set(d * Math.sin(this.yaw) * Math.cos(this.pitch), d * Math.sin(this.pitch), d * Math.cos(this.yaw) * Math.cos(this.pitch));
      this.cam.lookAt(0, this.wide < 1 ? 0.5 : -0.9, 0);
      this.r.render(this.s, this.cam);
    }
    screen(x, y, z) {
      const v = this.v.set(x, y, z).project(this.cam),
        c = this.r.domElement;
      return [((v.x + 1) / 2) * c.clientWidth, ((1 - v.y) / 2) * c.clientHeight];
    }
  }
  Scene.white = new T.Color(0xffffff);
  Object.assign(Scene, { lift });
  root.BellScene = Scene;
})(window);
