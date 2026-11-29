'use strict';
/* ============================================================
   SOLAR SYSTEM SCOPE — centre hero of the dashboard (Sun, Earth, Moon, Mars).
   Replaces the old Earth/Moon/Mars globe (globe.js).

   Public API (used by app.js):
     SOLAR.init(hostEl, { body(id), region(id) })
     SOLAR.focus('earth' | 'moon' | 'mars' | 'sun')   fly the camera to a body
     SOLAR.overview()                                 back to the full view
     SOLAR.setActiveRegion(regionId)                  highlight a site chip
     SOLAR.setLinks([{ from, to, color }])            analog links between bodies
     SOLAR.resize()
   ============================================================ */
const SOLAR = (() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const short = n => String(n).split('(')[0].trim();
const regionList = () => (typeof REGIONS !== 'undefined' ? REGIONS : []);
const regionMap = () => (typeof REG !== 'undefined' ? REG : {});

/* ---------- procedural textures ---------- */
const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
const vn = (x, y, s) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi,
  u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (hash(xi, yi, s) * (1 - u) + hash(xi + 1, yi, s) * u) * (1 - v) + (hash(xi, yi + 1, s) * (1 - u) + hash(xi + 1, yi + 1, s) * u) * v; };
const fbm = (x, y, s) => { let a = .5, f = 1, t = 0; for (let i = 0; i < 5; i++) { t += a * vn(x * f, y * f, s + i); f *= 2; a *= .5; } return t; };
const tn = (u, v, sc, s) => { const P = sc * 2; return fbm(u * P, v * sc, s) * (1 - u) + fbm((u - 1) * P, v * sc, s) * u; }; // wraps horizontally
const mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
function tex(fn, w = 256, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = fn(x / w, y / h), i = (y * w + x) * 4; d.data[i] = p[0]; d.data[i + 1] = p[1]; d.data[i + 2] = p[2]; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
const T = {
  sun: (u, v) => { const n = tn(u, v, 6, 1), m = mix([255, 120, 10], [255, 235, 110], n * 1.6 - .2); return mix(m, [255, 255, 220], (tn(u, v, 14, 5) - .6) * 3); },
  moon: (u, v) => mix([95, 92, 90], [185, 180, 172], tn(u, v, 8, 2) * 1.4 - .15),
  earth: (u, v) => { const n = tn(u, v, 4, 4), pole = Math.abs(v - .5) > .43;
    let c = n > .52 ? mix([40, 110, 50], [150, 125, 80], (n - .52) * 4 + Math.abs(v - .5) * 1.5) : mix([8, 35, 95], [35, 95, 185], n * 2.2);
    c = mix(c, [255, 255, 255], (tn(u, v, 5, 9) - .52) * 5); return pole ? [240, 245, 255] : c; },
  mars: (u, v) => mix([140, 62, 40], [208, 128, 84], tn(u, v, 5, 6) * 1.6 - .25)
};

/* ---------- bodies (visual scale, real periods in days) ---------- */
const BODIES = [
  { id: 'sun', name: 'SUN', r: 2.6, a: 0, tex: 'sun', rotationDays: 25, tiltDeg: 7.25, info: ['1,392,700 km', '\u2014', '\u2014', '25 days', 'Holds 99.8% of the solar system\u2019s mass.'] },
  { id: 'earth', name: 'EARTH', r: 1.2, a: 11.5, P: 365.25, ph: .75, tex: 'earth', rotationDays: .9973, tiltDeg: 23.44, info: ['12,742 km', '1.00 AU', '365.25 days', '23 h 56 m', 'The only known world with liquid surface water and life.'] },
  { id: 'moon', name: 'MOON', r: .34, of: 'earth', dist: 2.4, P: 27.3, tex: 'moon', rotationDays: 27.3, tiltDeg: 6.68, info: ['3,474 km', '384,400 km from Earth', '27.3 days', '27.3 days (tidally locked)', 'Earth\u2019s only natural satellite, and the only other world humans have visited.'] },
  { id: 'mars', name: 'MARS', r: .7, a: 18.5, P: 687, ph: 3.2, tex: 'mars', rotationDays: 1.02595, tiltDeg: 25.19, info: ['6,779 km', '1.52 AU', '687 days', '24 h 37 m', 'Home to Olympus Mons, the tallest volcano known.'] }
];
// bodies that carry analog sites in the dashboard
const DASH_BODIES = new Set(['earth', 'moon', 'mars']);
const INNER = 36, EPOCH = Date.UTC(2017, 4, 10, 11, 11);

const state = { arcs: [], activeRegion: null };
const API = {
  init,
  resize() {}, focus() {}, overview() {},
  setLinks(a) { state.arcs = a || []; },
  setActiveRegion(id) { state.activeRegion = id; }
};

function fail(host, msg) { const d = document.createElement('div'); d.className = 'ss-fail'; d.textContent = msg; host.appendChild(d); }

function init(host, cb) {
  cb = cb || {};
  if (!host) return;
  const canvas = $('.ss-gl', host), labelsEl = $('.ss-labels', host), infoBox = $('#ssInfo', host), pauseButton = $('#ssPause', host);
  if (typeof THREE === 'undefined' || !THREE.OrbitControls) { fail(host, 'The 3D engine could not be loaded. Check your connection and reload.'); return; }
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); }
  catch (e) { fail(host, 'WebGL is not available in this browser.'); return; }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x000000, 45, 280);
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 3000);
  camera.position.set(1.5, INNER * .5, INNER * .87);
  const controls = new THREE.OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: .06, minDistance: 3, maxDistance: 600, maxPolarAngle: Math.PI * .92 });
  controls.target.set(0, 0, 0);

  // Milky Way sky dome
  {
    const milkyWayTexture = new THREE.TextureLoader().load('assets/milky-way.jpg');
    milkyWayTexture.encoding = THREE.sRGBEncoding;
    milkyWayTexture.anisotropy = 8;
    const milkyWay = new THREE.Mesh(
      new THREE.SphereGeometry(900, 64, 32),
      new THREE.MeshBasicMaterial({
        map: milkyWayTexture,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
      })
    );
    milkyWay.renderOrder = -10;
    scene.add(milkyWay);
  }

  scene.add(new THREE.AmbientLight(0x6a7a99, .35));
  scene.add(new THREE.PointLight(0xfff0d0, 2.2, 0, 1.2));

  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sph = r => { const u = R() * 2 - 1, t = R() * 6.2832, s = Math.sqrt(1 - u * u); return new THREE.Vector3(s * Math.cos(t), u, s * Math.sin(t)).multiplyScalar(r); };

  // stars
  { const n = 7000, p = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { sph(500 + R() * 200).toArray(p, i * 3); const b = .35 + R() * .65, w = R();
      c.set([b * (.8 + .2 * w), b * (.85 + .15 * w), b], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, vertexColors: true, fog: false }))); }

  const starTwinkles = [];
  {
    let seed = 24681357;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(.18, 'rgba(220,242,255,.82)');
    gradient.addColorStop(1, 'rgba(120,190,255,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(canvas);
    for (let i = 0; i < 22; i++) {
      const u = random() * 2 - 1, angle = random() * 6.2832, radius = 500 + random() * 130;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map, color: i % 4 === 0 ? 0x9ddcff : 0xe7f4ff,
        transparent: true, opacity: .08, depthWrite: false, fog: false,
        blending: THREE.AdditiveBlending
      }));
      const planar = Math.sqrt(1 - u * u);
      sprite.position.set(Math.cos(angle) * planar * radius, u * radius, Math.sin(angle) * planar * radius);
      const size = 1.8 + random() * 2.2;
      sprite.scale.set(size, size, 1);
      scene.add(sprite);
      starTwinkles.push({ sprite, phase: random() * 6.2832, speed: .7 + random() * .8, brightness: .25 + random() * .4 });
    }
  }

  // constellation network
  const constel = new THREE.Group(); scene.add(constel);
  { const seg = [], dots = [];
    for (let k = 0; k < 26; k++) { let p = sph(380); const pts = [p.clone()];
      for (let i = 0; i < 6 + (R() * 4 | 0); i++) { p = p.clone().add(new THREE.Vector3(R() - .5, R() - .5, R() - .5).multiplyScalar(110)); pts.push(p); }
      pts.forEach((q, i) => { dots.push(q.x, q.y, q.z); if (i) { const a = pts[R() < .3 && i > 1 ? i - 2 : i - 1]; seg.push(a.x, a.y, a.z, q.x, q.y, q.z); } }); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    constel.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2f7bd0, transparent: true, opacity: .75, fog: false })));
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
    constel.add(new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xbfe0ff, size: 2.5, sizeAttenuation: false, fog: false }))); }

  // grid plane
  const grid = new THREE.GridHelper(500, 250, 0x8fb0d0, 0x8fb0d0);
  grid.position.y = -.8; grid.material.transparent = true; grid.material.opacity = .32; scene.add(grid);

  // asteroid belt
  const belt = (() => { const n = 3500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = R() * 6.2832, r = 21.5 + R() * 5 + (R() - .5) * 1.5; p.set([Math.cos(a) * r, (R() - .5) * 1.2, Math.sin(a) * r], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc4beb2, size: .16, sizeAttenuation: true, transparent: true, opacity: .85 })); scene.add(m); return m; })();

  // sun glow
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 250; const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,210,100,.95)'); r.addColorStop(.25, 'rgba(255,170,50,.45)'); r.addColorStop(1, 'rgba(255,140,20,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();

  /* ---------- build bodies + orbits ---------- */
  const orbits = new THREE.Group(); scene.add(orbits);
  const linkGroup = new THREE.Group(); scene.add(linkGroup);
  const sim = { ms: EPOCH, playing: true, daysPerSec: 5, visualRotationScale: .01 };
  if (pauseButton) {
    pauseButton.addEventListener('click', () => {
      sim.playing = !sim.playing;
      const label = sim.playing ? 'Pause planetary motion' : 'Resume planetary motion';
      pauseButton.setAttribute('aria-label', label);
      pauseButton.setAttribute('title', label);
      pauseButton.setAttribute('aria-pressed', String(!sim.playing));
    });
  }
  const d0 = sim.ms / 864e5;
  const textureLoader = new THREE.TextureLoader();
  const mapPaths = {
    earth: 'assets/textures/earth-daymap.jpg',
    mars: 'assets/textures/mars.jpg',
    moon: 'assets/textures/moon.jpg'
  };
  const mapPicks = [];
  const siteMarkers = [];
  const markerObjects = new Map();
  const markerGlowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(.24, 'rgba(255,255,255,.92)');
    r.addColorStop(.58, 'rgba(255,255,255,.25)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const makeAtmosphere = (color, opacity) => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { glowColor: { value: new THREE.Color(color) }, glowOpacity: { value: opacity } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPosition = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float glowOpacity;
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      void main() {
        float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.4);
        gl_FragColor = vec4(glowColor, rim * glowOpacity);
      }
    `
  });

  BODIES.forEach(b => {
    b.pivot = new THREE.Object3D(); scene.add(b.pivot);
    b.surface = new THREE.Group();
    b.surface.rotation.z = THREE.MathUtils.degToRad(b.tiltDeg || 0);
    b.pivot.add(b.surface);
    const geo = new THREE.SphereGeometry(b.r, 48, 32), map = tex(T[b.tex]);
    const material = b.id === 'sun'
      ? new THREE.MeshBasicMaterial({ map })
      : new THREE.MeshStandardMaterial({ map, roughness: .92, metalness: 0 });
    b.mesh = new THREE.Mesh(geo, material);
    b.surface.add(b.mesh);
    b.mesh.userData.body = b;

    if (mapPaths[b.id]) {
      textureLoader.load(mapPaths[b.id], loadedMap => {
        loadedMap.encoding = THREE.sRGBEncoding;
        loadedMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        b.mesh.material.map = loadedMap;
        b.mesh.material.needsUpdate = true;
      }, undefined, error => {
        console.error(`Unable to load ${b.name} surface map from ${mapPaths[b.id]}.`, error);
      });
    }

    if (b.id === 'earth') {
      const cloudMaterial = new THREE.MeshStandardMaterial({
        transparent: true,
        opacity: .24,
        depthWrite: false,
        roughness: 1
      });
      b.clouds = new THREE.Mesh(new THREE.SphereGeometry(b.r * 1.009, 48, 32), cloudMaterial);
      b.surface.add(b.clouds);
      textureLoader.load('assets/textures/earth-clouds.jpg', cloudsMap => {
        cloudsMap.encoding = THREE.sRGBEncoding;
        cloudsMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        cloudMaterial.map = cloudsMap;
        cloudMaterial.alphaMap = cloudsMap;
        cloudMaterial.needsUpdate = true;
      }, undefined, error => {
        console.error('Unable to load the Earth cloud map from assets/textures/earth-clouds.jpg.', error);
      });
      const atmosphere = new THREE.Mesh(
        new THREE.SphereGeometry(b.r * 1.045, 48, 32),
        makeAtmosphere(0x4ca8ff, .48)
      );
      b.surface.add(atmosphere);
    } else if (b.id === 'mars') {
      const atmosphere = new THREE.Mesh(
        new THREE.SphereGeometry(b.r * 1.025, 48, 32),
        makeAtmosphere(0xff865c, .2)
      );
      b.surface.add(atmosphere);
    }

    if (DASH_BODIES.has(b.id)) {
      const markerColor = b.id === 'earth' ? 0xff8a50 : (b.id === 'mars' ? 0x38d8ff : 0xd8d7e6);
      regionList().filter(region => region.body === b.id).forEach((region, index) => {
        if (!Number.isFinite(region.lat) || !Number.isFinite(region.lon)) return;
        const phi = (region.lon + 180) * Math.PI / 180;
        const theta = (90 - region.lat) * Math.PI / 180;
        const normal = new THREE.Vector3(
          -Math.cos(phi) * Math.sin(theta),
          Math.cos(theta),
          Math.sin(phi) * Math.sin(theta)
        ).normalize();
        const marker = new THREE.Group();
        marker.position.copy(normal).multiplyScalar(b.r * 1.025);
        b.mesh.add(marker);
        markerObjects.set(region.id, marker);

        const coreRadius = b.r * .018;
        const core = new THREE.Mesh(
          new THREE.SphereGeometry(coreRadius, 12, 8),
          new THREE.MeshBasicMaterial({ color: markerColor, depthWrite: false })
        );
        core.userData.regionId = region.id;
        marker.add(core);
        mapPicks.push(core);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(coreRadius * 1.45, coreRadius * 1.85, 24),
          new THREE.MeshBasicMaterial({ color: markerColor, transparent: true, opacity: .72, depthWrite: false, side: THREE.DoubleSide })
        );
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        marker.add(ring);

        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: markerGlowTex,
          color: markerColor,
          transparent: true,
          opacity: .7,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        }));
        const haloSize = coreRadius * 7;
        halo.scale.set(haloSize, haloSize, 1);
        marker.add(halo);
        siteMarkers.push({ id: region.id, core, ring, halo, haloSize, phase: index * 1.7 });
      });
    }

    if (b.id === 'sun') { [[14, 1], [30, .45]].forEach(([s, o]) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: o, fog: false })); sp.scale.set(s, s, 1); b.pivot.add(sp); }); }
    if (b.a) { const pts = []; for (let k = 0; k <= 256; k++) { const t = k / 256 * 6.2832; pts.push(new THREE.Vector3(Math.cos(t) * b.a, 0, Math.sin(t) * b.a)); }
      orbits.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xdcecff, transparent: true, opacity: .6 }))); }
    b.label = document.createElement('div'); b.label.className = 'ss-lbl'; b.label.textContent = b.name;
    b.label.addEventListener('click', () => pick(b)); labelsEl.appendChild(b.label);
  });
  const byId = id => BODIES.find(b => b.id === id);

  function place() {
    const d = sim.ms / 864e5 - d0;
    BODIES.forEach(b => {
      if (b.a) { const t = b.ph + 6.28318 * d / b.P; b.pivot.position.set(Math.cos(t) * b.a, 0, Math.sin(t) * b.a); }
      else if (b.of) { const c = byId(b.of).pivot.position, m = d / b.P * 6.28318; b.pivot.position.set(c.x + Math.cos(m) * b.dist, 0, c.z + Math.sin(m) * b.dist); }
    });
  }

  /* ---------- analog links between bodies (driven by the similarity engine in app.js) ---------- */
  let links = [];
  function rebuildLinks() {
    links.forEach(l => { linkGroup.remove(l.line); l.line.geometry.dispose(); l.line.material.dispose(); }); links = [];
    const RM = regionMap();
    (state.arcs || []).forEach(a => {
      const ra = RM[a.from], rb = RM[a.to]; if (!ra || !rb) return;
      const A = byId(ra.body), B = byId(rb.body); if (!A || !B || A === B) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: a.color, transparent: true, opacity: .9, fog: false })); line.frustumCulled = false;
      linkGroup.add(line);
      links.push({
        from: markerObjects.get(a.from) || A.pivot,
        to: markerObjects.get(a.to) || B.pivot,
        line
      });
    });
  }
  const wa = new THREE.Vector3(), wb = new THREE.Vector3();
  function updateLinks() { links.forEach(l => { l.from.getWorldPosition(wa); l.to.getWorldPosition(wb);
    const p = l.line.geometry.attributes.position; p.setXYZ(0, wa.x, wa.y, wa.z); p.setXYZ(1, wb.x, wb.y, wb.z); p.needsUpdate = true; }); }

  /* ---------- camera focus ---------- */
  let sel = null; const want = { on: false, d: INNER, t: new THREE.Vector3(), distOn: true }, tmp = new THREE.Vector3();
  controls.addEventListener('start', () => { want.distOn = false; if (!sel) want.on = false; });
  function applyCam() {
    if (!want.on) return;
    const goal = sel ? sel.pivot.getWorldPosition(tmp) : want.t, old = controls.target.clone();
    controls.target.lerp(goal, .08); camera.position.add(controls.target.clone().sub(old));
    if (want.distOn) { const dir = camera.position.clone().sub(controls.target), d = dir.length(); dir.setLength(d + (want.d - d) * .06);
      camera.position.copy(controls.target).add(dir); if (!sel && Math.abs(d - want.d) < .1 && controls.target.distanceTo(want.t) < .1) want.on = false; }
  }
  function overview(dist) {
    sel = null; infoBox.classList.add('ss-hidden'); $$('.ss-lbl', host).forEach(l => l.classList.remove('ss-sel'));
    Object.assign(want, { on: true, d: dist, distOn: true }); want.t.set(0, 0, 0);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.y < .25) { camera.position.copy(controls.target).add(new THREE.Vector3(.04, .5, .87).multiplyScalar(camera.position.distanceTo(controls.target))); }
  }
  function chipsFor(b) {
    const rs = regionList().filter(r => r.body === b.id); if (!rs.length) return '';
    const siteLabel = b.id === 'earth' ? 'EARTH ANALOG SITES' : `${b.name} TARGET SITES`;
    return `<h3>${siteLabel} · ${rs.length}</h3><p class="ss-marker-hint">Select a glowing surface marker or a site below.</p><div class="ss-chips">${rs.map(r => `<button type="button" class="ss-chip${r.id === state.activeRegion ? ' ss-on' : ''}" data-region="${esc(r.id)}">${esc(short(r.name))}</button>`).join('')}</div>`;
  }
  function select(b) {
    sel = b; $$('.ss-lbl', host).forEach(l => l.classList.toggle('ss-sel', l === b.label));
    Object.assign(want, { on: true, d: Math.max(7, b.r * 6), distOn: true });
    const [dia, dist, per, day, fact] = b.info, pane = $('.ss-pane', infoBox);
    pane.innerHTML = `<h2>${b.name}<button type="button" aria-label="Close" class="ss-x">&times;</button></h2><dl><dt>Diameter</dt><dd>${dia}</dd><dt>Distance</dt><dd>${dist}</dd><dt>Orbit</dt><dd>${per}</dd><dt>Day</dt><dd>${day}</dd></dl><p>${fact}</p>${chipsFor(b)}`;
    infoBox.classList.remove('ss-hidden');
    $('.ss-x', pane).onclick = () => overview(want.d);
    $$('.ss-chip', pane).forEach(c => c.onclick = () => cb.region && cb.region(c.dataset.region));
  }
  // a click made by the person: focus the body and tell the dashboard
  function pick(b) { select(b); if (cb.body && DASH_BODIES.has(b.id)) cb.body(b.id); }

  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; host.focus({ preventScroll: true }); });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const ray = new THREE.Raycaster(), r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const hit = ray.intersectObjects([...mapPicks, ...BODIES.map(b => b.mesh)])[0];
    if (hit) {
      if (hit.object.userData.regionId) cb.region && cb.region(hit.object.userData.regionId);
      else if (hit.object.userData.body) pick(hit.object.userData.body);
    }
  });
  // Escape returns to the overview only while the scope itself has focus (never hijacks the dashboard)
  host.addEventListener('keydown', e => { if (e.key === 'Escape') overview(want.d); });

  /* ---------- loop ---------- */
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(host); else addEventListener('resize', resize);
  resize();
  const v = new THREE.Vector3(), clk = new THREE.Clock();
  function labels() { const w = host.clientWidth, h = host.clientHeight, k = h / 2 / Math.tan(camera.fov * Math.PI / 360);
    BODIES.forEach(b => { b.pivot.getWorldPosition(v); const dist = v.distanceTo(camera.position); v.project(camera);
      let vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      if (b.id === 'moon' && sel !== b && dist > 26) vis = false;   // keep Earth's label readable when zoomed out
      b.label.style.display = vis ? '' : 'none'; if (!vis) return;
      b.label.style.left = (v.x * .5 + .5) * w + 'px'; b.label.style.top = (-v.y * .5 + .5) * h + b.r / dist * k + 8 + 'px'; }); }
  function frame() {
    requestAnimationFrame(frame); const dt = Math.min(clk.getDelta(), .1);
    if (!host.clientWidth || document.hidden) return;   // home tab hidden: skip all work
    if (sim.playing) {
      sim.ms += dt * sim.daysPerSec * 864e5;
      BODIES.forEach(b => {
        const rotationScale = sim.visualRotationScale * (b.id === 'sun' ? 2 : 1);
        b.mesh.rotation.y += dt * sim.daysPerSec * rotationScale * 6.28318 / b.rotationDays;
        if (b.clouds) b.clouds.rotation.y += dt * sim.daysPerSec * sim.visualRotationScale * 6.28318 / (b.rotationDays * .99);
      });
      belt.rotation.y += dt * .01;
    }
    starTwinkles.forEach(twinkle => {
      const flash = Math.pow(Math.max(0, Math.sin(clk.elapsedTime * twinkle.speed + twinkle.phase)), 12);
      twinkle.sprite.material.opacity = .08 + twinkle.brightness * flash;
    });
    siteMarkers.forEach(marker => {
      const active = marker.id === state.activeRegion;
      const pulse = 1 + Math.sin(clk.elapsedTime * 3.2 + marker.phase) * .1;
      const scale = pulse * (active ? 1.45 : 1);
      marker.core.scale.setScalar(scale);
      marker.ring.scale.setScalar(scale);
      marker.ring.material.opacity = active ? .98 : .72;
      marker.halo.scale.set(marker.haloSize * scale, marker.haloSize * scale, 1);
      marker.halo.material.opacity = active ? .95 : .7;
    });
    place(); updateLinks(); applyCam(); controls.update(); labels(); renderer.render(scene, camera);
  }

  /* ---------- public API goes live ---------- */
  Object.assign(API, {
    resize,
    focus(id) { const b = byId(id); if (b) select(b); },
    overview() { overview(INNER); },
    setLinks(a) { state.arcs = a || []; rebuildLinks(); },
    setActiveRegion(id) {
      state.activeRegion = id;
      $$('.ss-chip', host).forEach(c => c.classList.toggle('ss-on', c.dataset.region === id));
    }
  });
  place(); rebuildLinks(); frame();
}

return API;
})();
if (typeof module !== 'undefined') module.exports = SOLAR;
