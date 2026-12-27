// Hero scene: a few glossy, minimal shapes lit like a product shot. They float, follow the pointer with a
// soft parallax, tilt with scroll, and stay out of the way of the headline. Needs the global THREE
// (vendor/three.min.js); landing.js loads this file lazily and only when WebGL exists.
(function () {
  const canvas = document.getElementById('gl');
  if (!canvas || !window.THREE) return;
  const hero = canvas.parentElement;
  const root = document.documentElement;
  const reduce =
    matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.motion === 'reduce';

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return;
  }
  const strong = (navigator.hardwareConcurrency || 4) > 4;
  renderer.setPixelRatio(Math.min(devicePixelRatio, strong ? 2 : 1.5));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.z = 24;
  const DIST = 24;
  const TAN = Math.tan((30 * Math.PI) / 360);

  /* ---------- studio lighting: soft boxes reflected in the glossy surfaces ---------- */
  const studio = new THREE.Scene();
  // vertical gradient dome: lighter at the top, almost black at the bottom (vertex colours keep it a basic material)
  const domeGeometry = new THREE.SphereGeometry(40, 48, 24);
  const top = new THREE.Color(0x2d3480);
  const bottom = new THREE.Color(0x0b0c1c);
  const colors = [];
  const position = domeGeometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const h = position.getY(i) / 40;
    const t = Math.min(1, Math.max(0, (h + 0.6) / 1.5));
    const c = bottom.clone().lerp(top, t * t * (3 - 2 * t));
    colors.push(c.r, c.g, c.b);
  }
  domeGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  studio.add(
    new THREE.Mesh(
      domeGeometry,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }),
    ),
  );

  const softbox = (w, h, x, y, z, color, power) => {
    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    material.color.multiplyScalar(power);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    plane.position.set(x, y, z);
    plane.lookAt(0, 0, 0);
    studio.add(plane);
  };
  softbox(12, 7, -9, 11, 9, 0xffffff, 5.5); // key light, top left
  softbox(2.2, 16, 13, 2, 4, 0xffffff, 4); // long strip on the right
  softbox(16, 3, 0, 7, -11, 0x9aa5ff, 4); // cool rim from behind
  softbox(26, 7, 0, -12, 4, 0x4450ff, 0.9); // soft blue bounce from below
  softbox(3, 9, -13, -2, -3, 0xffffff, 2.4); // soft fill on the left
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.015).texture;

  /* ---------- materials ---------- */
  const gloss = (color, extra) =>
    new THREE.MeshPhysicalMaterial(
      Object.assign(
        {
          color,
          roughness: 0.16,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.15,
        },
        extra,
      ),
    );
  const M = {
    blue: gloss(0x1626f0, { envMapIntensity: 0.95 }),
    black: gloss(0x07070e, { roughness: 0.24 }),
    white: gloss(0xf3f4ff, { roughness: 0.3, clearcoat: 0.7 }),
  };
  const isDark = () => root.dataset.theme === 'dark';
  const applyTheme = () => {
    // near-black shapes would vanish on a dark page, so they turn graphite there
    M.black.color.setHex(isDark() ? 0x2b2b46 : 0x07070e);
    M.white.color.setHex(isDark() ? 0xe4e6ff : 0xf3f4ff);
  };
  applyTheme();

  /* ---------- geometry (smooth, high segment counts) ---------- */
  const SEG = strong ? 1 : 0.75;
  const roundedBox = (w, h, d, r) => {
    const x = (w - 2 * r) / 2;
    const y = (h - 2 * r) / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-x, -y);
    shape.lineTo(x, -y);
    shape.lineTo(x, y);
    shape.lineTo(-x, y);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: d - 2 * r,
      bevelEnabled: true,
      bevelThickness: r,
      bevelSize: r,
      bevelSegments: Math.round(14 * SEG),
      curveSegments: 1,
    });
    geometry.center();
    geometry.computeVertexNormals();
    return geometry;
  };
  const arc = (cx, cy, r, from, to, n) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
    return pts;
  };
  // A thick ring with a hole, edges fully rounded (profile spun around the Y axis)
  const puck = (inner, outer, h, r) => {
    const n = Math.round(12 * SEG);
    const hh = h / 2;
    const pts = [
      ...arc(inner + r, hh - r, r, Math.PI, Math.PI / 2, n),
      ...arc(outer - r, hh - r, r, Math.PI / 2, 0, n),
      ...arc(outer - r, -hh + r, r, 0, -Math.PI / 2, n),
      ...arc(inner + r, -hh + r, r, -Math.PI / 2, -Math.PI, n),
    ];
    return new THREE.LatheGeometry(pts, Math.round(96 * SEG));
  };
  const pill = (radius, length) => {
    const n = Math.round(24 * SEG);
    const half = length / 2;
    const pts = [
      ...arc(0, -half, radius, -Math.PI / 2, 0, n).map(
        (p) => new THREE.Vector2(Math.max(p.x, 0.0001), p.y),
      ),
      ...arc(0, half, radius, 0, Math.PI / 2, n).map(
        (p) => new THREE.Vector2(Math.max(p.x, 0.0001), p.y),
      ),
    ];
    return new THREE.LatheGeometry(pts, Math.round(96 * SEG));
  };
  const G = {
    sphere: new THREE.SphereGeometry(1, Math.round(128 * SEG), Math.round(96 * SEG)),
    ring: new THREE.TorusGeometry(1, 0.27, Math.round(72 * SEG), Math.round(200 * SEG)),
    puck: puck(0.34, 1, 0.62, 0.22),
    pill: pill(0.4, 1.5),
    cube: roundedBox(1.5, 1.5, 1.5, 0.3),
  };

  /* ---------- the composition: [geometry, material, size, x, y, depth, tilt] ---------- */
  const group = new THREE.Group();
  scene.add(group);
  const SPECS = [
    ['sphere', 'blue', 2.05, 0.6, 0.02, 0, [0, 0, 0]],
    ['ring', 'black', 1.2, 0.2, 0.52, 1.2, [1.15, 0.35, 0.2]],
    ['pill', 'white', 1.15, 0.9, -0.5, 0.8, [0.4, 0.2, 0.85]],
    ['puck', 'blue', 0.78, 0.34, -0.58, 1.6, [1.2, 0.3, 0.2]],
    ['cube', 'black', 0.78, 0.9, 0.56, 0.3, [0.5, 0.6, 0.15]],
    ['sphere', 'white', 0.38, 0.3, -0.06, 2.4, [0, 0, 0]],
  ];
  const bodies = SPECS.map(([g, m, size, nx, ny, z, tilt], i) => {
    const mesh = new THREE.Mesh(G[g], M[m]);
    mesh.rotation.set(tilt[0], tilt[1], tilt[2]);
    group.add(mesh);
    return {
      mesh,
      size,
      nx,
      ny,
      z,
      i,
      home: new THREE.Vector3(),
      pos: new THREE.Vector3(),
      spin: new THREE.Vector3(0.08 + 0.05 * i, 0.12 + 0.03 * i, 0.04),
      bob: 0.28 + 0.07 * i,
      phase: i * 1.7,
      delay: 0.08 * i,
    };
  });

  let W = 1,
    H = 1,
    halfW = 8,
    halfH = 6,
    unit = 1,
    narrow = false;
  function layout() {
    const r = hero.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    halfH = TAN * DIST;
    halfW = halfH * camera.aspect;
    narrow = W < 700;
    unit = Math.min(1, halfW / (narrow ? 5 : 8.5));
    for (const b of bodies) {
      b.mesh.visible = !narrow || b.i < 4;
      b.home.set(
        b.nx * halfW * (narrow ? 0.85 : 1),
        b.ny * halfH * 0.8 + (narrow ? halfH * 0.3 : 0),
        b.z,
      );
      if (!b.placed) {
        b.pos.copy(b.home);
        b.placed = true;
      }
    }
  }
  layout();

  const ptr = { x: 0, y: 0, tx: 0, ty: 0, in: false };
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    ptr.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    ptr.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ptr.in = true;
  });
  hero.addEventListener('pointerleave', () => {
    ptr.in = false;
    ptr.tx = 0;
    ptr.ty = 0;
  });

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const tmp = new THREE.Vector3();
  function step(dt, t) {
    ptr.x += (ptr.tx - ptr.x) * (1 - Math.exp(-dt * 4));
    ptr.y += (ptr.ty - ptr.y) * (1 - Math.exp(-dt * 4));
    group.rotation.y = ptr.x * 0.16;
    group.rotation.x = -ptr.y * 0.09;
    const px = ptr.x * halfW;
    const py = ptr.y * halfH;
    const smooth = 1 - Math.exp(-dt * 5);
    for (const b of bodies) {
      tmp.copy(b.home);
      tmp.y += Math.sin(t * 0.7 + b.phase) * b.bob * unit;
      tmp.x += Math.cos(t * 0.5 + b.phase) * b.bob * 0.4 * unit;
      tmp.x -= ptr.x * (0.25 + b.z * 0.28) * unit; // nearer shapes move more: parallax
      tmp.y -= ptr.y * (0.15 + b.z * 0.2) * unit;
      if (ptr.in) {
        const dx = tmp.x - px;
        const dy = tmp.y - py;
        const d = Math.hypot(dx, dy) || 0.001;
        const radius = (b.size + 1.6) * unit;
        if (d < radius) {
          const push = Math.pow(1 - d / radius, 2) * 1.8 * unit;
          tmp.x += (dx / d) * push;
          tmp.y += (dy / d) * push;
        }
      }
      b.pos.lerp(tmp, smooth);
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.x += b.spin.x * dt;
      b.mesh.rotation.y += b.spin.y * dt;
      b.mesh.rotation.z += b.spin.z * dt;
      const intro = reduce ? 1 : ease(Math.min(1, Math.max(0, (t - b.delay) / 1.2)));
      b.mesh.scale.setScalar(Math.max(0.0001, b.size * unit * intro));
    }
  }

  let visible = true,
    last = performance.now(),
    t = 0,
    shown = false,
    raf = 0;
  let paused = Boolean(window.aydopeMotionPaused && window.aydopeMotionPaused());
  const still = () => reduce || paused;

  function draw() {
    const hp = window.aydopeHeroP || 0;
    group.position.y = hp * halfH * 0.9;
    group.rotation.y += hp * 0.5;
    renderer.render(scene, camera);
    group.rotation.y -= hp * 0.5;
    if (!shown) {
      shown = true;
      root.classList.add('gl-ok');
    }
  }
  function frame(now) {
    raf = 0;
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    const n = Math.max(1, Math.min(6, Math.ceil(elapsed * 60)));
    for (let k = 0; k < n; k++) {
      t += elapsed / n;
      step(elapsed / n, t);
    }
    draw();
    if (visible && !still() && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function start() {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  if (still()) {
    t = 2; // past the entrance animation, a calm still frame
    for (let i = 0; i < 90; i++) step(1 / 60, t);
    draw();
  } else {
    start();
  }

  window.addEventListener('aydope:motion', (e) => {
    paused = e.detail.paused;
    if (!paused) start();
  });
  window.addEventListener('aydope:theme', () => {
    applyTheme();
    if (still()) draw();
  });
  new IntersectionObserver((e) => {
    visible = e[0].isIntersecting;
    if (visible) start();
  }).observe(hero);
  document.addEventListener('visibilitychange', () => !document.hidden && start());
  addEventListener('resize', () => {
    layout();
    if (still()) draw();
  });
  let stillQueued = false;
  addEventListener(
    'scroll',
    () => {
      if (!still() || stillQueued || !visible) return;
      stillQueued = true;
      requestAnimationFrame(() => {
        stillQueued = false;
        draw();
      });
    },
    { passive: true },
  );
})();
