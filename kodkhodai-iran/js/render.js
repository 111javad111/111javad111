/* ===== کدخدای ایران — رندر سه‌بعدی WebGL (Three.js) با مش آدم‌ها و معماری ایرانی ===== */
const canvas = document.getElementById('gameCanvas');
let mouseWorld = { x: 15 * GAME.TILE, y: 15 * GAME.TILE };
const T3 = 4;                       // هر خانهٔ نقشه = ۴ واحد دنیای سه‌بعدی
const toW = v => v / GAME.TILE * T3;
const fromW = v => v / T3 * GAME.TILE;

let renderer, scene, camera, sun, hemi, ambient;
let terrainGroup, staticGroup, buildingGroup, citizenGroup, fxGroup;
let lastWorld = null;
let buildingMeshes = new Map(), citizenMeshes = new Map();
let previewMesh = null, previewKey = '', selectRing = null, auraRing = null, crownMat = null;
let snowPoints = null, snowPos = null;
let CW = 0, CH = 0, raycaster, groundPlane, pointerNDC;
let use2D = false, ctx2d = null;
let lastRenderT = performance.now();

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  taper: new THREE.CylinderGeometry(0.34, 0.5, 1, 10),
  sphere: new THREE.SphereGeometry(0.5, 12, 9),
  dome: new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  cone: new THREE.ConeGeometry(0.5, 1, 8),
  torus: new THREE.TorusGeometry(0.5, 0.16, 6, 14)
};
/* هندسه‌های پرجزئیات‌تر برای آدم‌ها (در صورت پشتیبانی Three.js) */
try { G.head = new THREE.SphereGeometry(0.5, 20, 16); } catch (e) { G.head = G.sphere; }
try { G.ball = new THREE.SphereGeometry(0.5, 14, 10); } catch (e) { G.ball = G.sphere; }
try {
  if (THREE.LatheGeometry && THREE.Vector2) {
    const prof = [[0.285, 0.16], [0.325, 0.24], [0.30, 0.48], [0.265, 0.78], [0.25, 1.06],
      [0.262, 1.30], [0.285, 1.44], [0.22, 1.54], [0.10, 1.585]]
      .map(p => new THREE.Vector2(p[0], p[1]));
    G.robe = new THREE.LatheGeometry(prof, 18);
  }
} catch (e) { /* بدون لِیت از taper استفاده می‌شود */ }
if (!G.robe) G.robe = G.taper;
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, ...opts }));
  return matCache.get(key);
}
function mesh(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, opts = {}) {
  const m = new THREE.Mesh(geo, mat(color, opts));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function box(color, x, y, z, sx, sy, sz, opts) { return mesh(G.box, color, x, y, z, sx, sy, sz, opts); }
function cyl(color, x, y, z, r, h, opts) { return mesh(G.cyl, color, x, y, z, r * 2, h, r * 2, opts); }
function dome(color, x, y, z, r, h, opts) { return mesh(G.dome, color, x, y, z, r * 2, h, r * 2, opts); }
function cone(color, x, y, z, r, h, opts) { return mesh(G.cone, color, x, y, z, r * 2, h, r * 2, opts); }
function archDoor(g, x, y, z, w = 0.85, h = 1.55, col = '#4a3222') {
  g.add(box(col, x, y + h * 0.36, z, w, h * 0.72, 0.12));
  g.add(mesh(G.dome, col, x, y + h * 0.72, z, w, h * 0.32, 0.12));
}

/* ---------- تکسچرهای رویه‌ای (بافت لباس، پوست، زمین) ---------- */
let TEX = null;
const GROUND_BASE = { grass: '#7ea95c', fertile: '#6da352', forest: '#5f8a4a', desert: '#dcba7d', mountain: '#9b9283', water: '#3a9cc4' };
function srand(seed) { let s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function makeCanvasTex(size, painter) {
  let c;
  try { c = document.createElement('canvas'); c.width = size; c.height = size; } catch (e) { return null; }
  let g = null;
  try { g = c.getContext('2d'); } catch (e) { return null; }
  if (!g) return null;
  try { painter(g, size); } catch (e) { return null; }
  if (typeof THREE.CanvasTexture !== 'function') return null;
  try {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
    return t;
  } catch (e) { return null; }
}
function blotches(g, size, rng, count, colors, rMin, rMax, aMax) {
  for (let i = 0; i < count; i++) {
    g.globalAlpha = 0.08 + rng() * aMax;
    g.fillStyle = colors[Math.floor(rng() * colors.length)];
    const r = rMin + rng() * (rMax - rMin);
    g.beginPath();
    if (g.ellipse) g.ellipse(rng() * size, rng() * size, r, r * (0.4 + rng() * 0.6), rng() * 3.14, 0, 6.29);
    else g.arc(rng() * size, rng() * size, r, 0, 6.29);
    g.fill();
  }
  g.globalAlpha = 1;
}
function speckles(g, size, rng, count, colors, sMax, alpha) {
  g.globalAlpha = alpha === undefined ? 0.5 : alpha;
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[Math.floor(rng() * colors.length)];
    const s = 1 + rng() * sMax;
    g.fillRect(rng() * size, rng() * size, s, s);
  }
  g.globalAlpha = 1;
}
function blades(g, size, rng, count, colors) {
  g.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const x = rng() * size, y = rng() * size, len = 3 + rng() * 6;
    g.strokeStyle = colors[Math.floor(rng() * colors.length)];
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 3, y - len); g.stroke();
  }
}
function groundPainter(type) {
  return function (g, size) {
    const rng = srand(type.length * 977 + type.charCodeAt(0) * 131);
    g.fillStyle = GROUND_BASE[type] || '#7ea95c';
    g.fillRect(0, 0, size, size);
    if (type === 'grass') {
      blotches(g, size, rng, 70, ['#8fb669', '#6d9e48', '#86b25f'], 10, 42, 0.25);
      blades(g, size, rng, 1300, ['#5d8a45', '#6da352', '#9dc47a', '#4f7d3c']);
      speckles(g, size, rng, 160, ['#8a6b46', '#a5835c'], 3, 0.35);
    } else if (type === 'fertile') {
      blotches(g, size, rng, 55, ['#7a5c38', '#5d8a45', '#86b25f'], 12, 48, 0.22);
      blades(g, size, rng, 900, ['#4f7d3c', '#6da352', '#2f5d2a']);
      speckles(g, size, rng, 240, ['#6b4f30', '#9c8464', '#8d8d84'], 3, 0.5);
    } else if (type === 'forest') {
      blotches(g, size, rng, 70, ['#4c7239', '#6d8a4b', '#3e6030'], 12, 44, 0.3);
      speckles(g, size, rng, 600, ['#8a6b3f', '#a5713a', '#7a5a33', '#5d7d3c'], 4, 0.55);
      g.lineWidth = 1.4;
      for (let i = 0; i < 70; i++) {
        g.strokeStyle = rng() < 0.5 ? '#5a4326' : '#7a5c36';
        const x = rng() * size, y = rng() * size;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rng() - 0.5) * 36, y + (rng() - 0.5) * 36); g.stroke();
      }
    } else if (type === 'desert') {
      blotches(g, size, rng, 40, ['#eed49e', '#cda968'], 16, 55, 0.2);
      g.lineWidth = 3;
      for (let y = 6; y < size; y += 15) {
        g.strokeStyle = rng() < 0.5 ? 'rgba(205,169,104,0.55)' : 'rgba(238,212,158,0.6)';
        g.beginPath();
        for (let x = 0; x <= size; x += 16) {
          const yy = y + Math.sin(x / 24 + y) * 3;
          if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
        }
        g.stroke();
      }
      speckles(g, size, rng, 320, ['#b08d55', '#8d8578', '#e8d3a0'], 3, 0.5);
    } else if (type === 'mountain') {
      blotches(g, size, rng, 60, ['#8a8172', '#aaa08f', '#7d7466'], 12, 46, 0.3);
      g.lineWidth = 2;
      for (let i = 0; i < 46; i++) {
        g.strokeStyle = rng() < 0.6 ? 'rgba(104,95,82,0.6)' : 'rgba(196,188,174,0.55)';
        let x = rng() * size, y = rng() * size;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += (rng() - 0.5) * 70; y += (rng() - 0.5) * 70; g.lineTo(x, y); }
        g.stroke();
      }
      speckles(g, size, rng, 1000, ['#6f675a', '#c4bcae', '#8d8578'], 3, 0.5);
    } else if (type === 'water') {
      const grad = g.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#4cb6dc'); grad.addColorStop(1, '#2c86b0');
      g.fillStyle = grad; g.fillRect(0, 0, size, size);
      blotches(g, size, rng, 36, ['#2f8fb8', '#5cc0e4'], 14, 50, 0.25);
      g.lineWidth = 2;
      for (let i = 0; i < 80; i++) {
        g.strokeStyle = rng() < 0.6 ? 'rgba(255,255,255,0.4)' : 'rgba(170,225,245,0.45)';
        const x = rng() * size, y = rng() * size, len = 8 + rng() * 26;
        g.beginPath();
        for (let px = 0; px <= len; px += 6) {
          const yy = y + Math.sin(px / 5 + i) * 2;
          if (px === 0) g.moveTo(x, yy); else g.lineTo(x + px, yy);
        }
        g.stroke();
      }
      speckles(g, size, rng, 160, ['#ffffff'], 2, 0.5);
    }
  };
}
function getTextures() {
  if (TEX) return TEX;
  TEX = { ground: {} };
  TEX.fabric = makeCanvasTex(256, function (g, size) {
    const rng = srand(42);
    g.fillStyle = '#eae4d8'; g.fillRect(0, 0, size, size);
    speckles(g, size, rng, 2800, ['#d9d2c2', '#f4efe4', '#cfc8b4'], 2, 0.5);
    g.lineWidth = 1;
    for (let y = 0; y < size; y += 3) {
      g.strokeStyle = 'rgba(95,82,60,0.10)';
      g.beginPath(); g.moveTo(0, y); g.lineTo(size, y); g.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const x = i * 32;
      const grad = g.createLinearGradient(x, 0, x + 32, 0);
      grad.addColorStop(0, 'rgba(80,68,48,0.20)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.10)');
      grad.addColorStop(1, 'rgba(80,68,48,0.20)');
      g.fillStyle = grad; g.fillRect(x, 0, 32, size);
    }
    g.fillStyle = 'rgba(122,84,40,0.75)'; g.fillRect(0, size - 46, size, 20);
    g.fillStyle = 'rgba(255,230,170,0.9)';
    for (let x = 8; x < size; x += 32) {
      g.beginPath(); g.moveTo(x, size - 40); g.lineTo(x + 8, size - 36); g.lineTo(x, size - 32); g.lineTo(x - 8, size - 36); g.closePath(); g.fill();
    }
  });
  TEX.skin = makeCanvasTex(128, function (g, size) {
    const rng = srand(7);
    g.fillStyle = '#f4e8d8'; g.fillRect(0, 0, size, size);
    blotches(g, size, rng, 40, ['#ecd9c2', '#f8eedd', '#e8d0b4'], 6, 22, 0.18);
    speckles(g, size, rng, 800, ['#e2c9a8', '#fbf3e6'], 2, 0.4);
  });
  TEX.bark = makeCanvasTex(128, function (g, size) {
    const rng = srand(99);
    g.fillStyle = '#6e4e32'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 110; i++) {
      g.strokeStyle = rng() < 0.5 ? '#553a24' : '#8a6a48';
      g.lineWidth = 1 + rng() * 3;
      const x = rng() * size;
      g.beginPath(); g.moveTo(x, rng() * size * 0.4);
      g.lineTo(x + (rng() - 0.5) * 10, size * (0.5 + rng() * 0.5)); g.stroke();
    }
    speckles(g, size, rng, 300, ['#4a3220', '#93714f'], 3, 0.5);
  });
  TEX.leaf = makeCanvasTex(128, function (g, size) {
    const rng = srand(123);
    g.fillStyle = '#e6eadd'; g.fillRect(0, 0, size, size);
    blotches(g, size, rng, 140, ['#ffffff', '#c6cdbc', '#dbe2cf', '#aeb8a0'], 4, 14, 0.5);
    speckles(g, size, rng, 500, ['#93a186', '#f4f7ec'], 3, 0.5);
  });
  for (const tp of Object.keys(GROUND_BASE)) TEX.ground[tp] = makeCanvasTex(256, groundPainter(tp));
  return TEX;
}
const _texMatCache = new Map();
function texMaterial(key, params) {
  if (_texMatCache.has(key)) return _texMatCache.get(key);
  let m = null;
  try { m = new THREE.MeshStandardMaterial(params); } catch (e) { m = null; }
  _texMatCache.set(key, m);
  return m;
}
function fabricMaterial(color) {
  const t = getTextures().fabric;
  const p = { color, roughness: 0.92, metalness: 0 };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = 0.02; }
  return texMaterial('fabric|' + color, p) || mat(color);
}
function skinMaterial(color) {
  const t = getTextures().skin;
  const p = { color, roughness: 0.62, metalness: 0 };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = 0.008; }
  return texMaterial('skin|' + color, p) || mat(color);
}
function groundMaterial(type) {
  const t = getTextures().ground[type];
  const p = { roughness: type === 'water' ? 0.32 : 0.96, metalness: type === 'water' ? 0.05 : 0 };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = type === 'water' ? 0.015 : 0.04; }
  else p.color = GROUND_BASE[type] || '#7ea95c';
  return texMaterial('ground|' + type, p) || mat(p.color || '#7ea95c');
}
function barkMaterial() {
  const t = getTextures().bark;
  const p = { color: '#8a6a48', roughness: 0.95, metalness: 0 };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = 0.03; }
  return texMaterial('bark', p) || mat('#6b4b30');
}
function leafMaterial() {
  const t = getTextures().leaf;
  const p = { color: '#ffffff', roughness: 0.9, metalness: 0 };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = 0.03; }
  return texMaterial('leaf', p) || mat('#4f8a4b');
}
function rockMaterial() {
  const t = getTextures().ground.mountain;
  const p = { color: '#b7ad9c', roughness: 0.95, metalness: 0, flatShading: true };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = 0.05; }
  return texMaterial('rock', p) || mat('#948b7c', { flatShading: true });
}
function sandBigMaterial() {
  let t = getTextures().ground.desert;
  try {
    if (t && t.clone) { t = t.clone(); t.needsUpdate = true; if (t.repeat && t.repeat.set) t.repeat.set(26, 26); }
  } catch (e) { /* تکسچر اصلی */ }
  const p = { color: '#d9bd85', roughness: 0.97, metalness: 0 };
  if (t) { p.map = t; p.bumpMap = t; p.bumpScale = 0.02; }
  return texMaterial('sandBig', p) || mat('#c2a678');
}
function part(geo, material, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/* ---------- راه‌اندازی ---------- */
function resizeCanvas() {
  const r = canvas.parentElement.getBoundingClientRect();
  CW = Math.max(100, r.width); CH = Math.max(100, r.height);
  if (camera) { camera.aspect = CW / CH; camera.updateProjectionMatrix(); }
  if (renderer) {
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(CW, CH, false);
  } else if (ctx2d) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(CW * dpr); canvas.height = Math.floor(CH * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}
window.addEventListener('resize', resizeCanvas);

function init3D() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9d6e5');
  scene.fog = new THREE.Fog('#cde3e8', 85, 220);

  camera = new THREE.PerspectiveCamera(55, 1, 0.2, 400);
  hemi = new THREE.HemisphereLight('#fff6e0', '#7a6a4f', 0.75);
  scene.add(hemi);
  ambient = new THREE.AmbientLight('#ffffff', 0.22);
  scene.add(ambient);
  sun = new THREE.DirectionalLight('#fff1cc', 1.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -75; sun.shadow.camera.right = 75;
  sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0012;
  scene.add(sun);
  scene.add(sun.target);

  terrainGroup = new THREE.Group(); scene.add(terrainGroup);
  staticGroup = new THREE.Group(); scene.add(staticGroup);
  buildingGroup = new THREE.Group(); scene.add(buildingGroup);
  citizenGroup = new THREE.Group(); scene.add(citizenGroup);
  fxGroup = new THREE.Group(); scene.add(fxGroup);

  raycaster = new THREE.Raycaster();
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  pointerNDC = new THREE.Vector2();
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
  } catch (e) {
    console.warn('WebGL در دسترس نیست؛ نمای سه‌بعدی جایگزین (Canvas) فعال شد.', e);
    renderer = null; use2D = true;
    try { ctx2d = canvas.getContext('2d'); } catch (e2) { ctx2d = null; }
  }
  resizeCanvas();
}

/* ---------- زمین، درختان، کوه‌ها ---------- */
const TERRAIN_COL = {
  grass: '#7ea95c', grass2: '#8fb669', fertile: '#6d9e48',
  forest: '#5f8a4a', desert: '#d8b774', mountain: '#9b9283', water: '#3a9cc4'
};
function buildTerrain() {
  terrainGroup.clear(); staticGroup.clear();
  const N = GAME.GRID;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const forestPos = [], mtnPos = [];
  const byType = {};
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = S.map[y][x];
    if (!byType[t.t]) byType[t.t] = [];
    byType[t.t].push([x, y, t.deco]);
    if (t.t === 'forest' && !t.b) forestPos.push([x, y]);
    if (t.t === 'mountain') mtnPos.push([x, y, t.deco]);
  }
  // برای هر نوع زمین یک InstancedMesh با تکسچر اختصاصی همان نوع
  for (const tp of Object.keys(byType)) {
    const list = byType[tp];
    const inst = new THREE.InstancedMesh(G.box, groundMaterial(tp), list.length);
    inst.receiveShadow = true;
    const h = tp === 'water' ? 0.22 : 0.5;
    list.forEach(([x, y, deco], i) => {
      col.set('#ffffff');
      col.multiplyScalar(0.9 + deco * 0.2);
      dummy.position.set((x + 0.5) * T3, -h / 2 + (tp === 'water' ? -0.14 : 0), (y + 0.5) * T3);
      dummy.scale.set(T3, h, T3);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    terrainGroup.add(inst);
  }

  // درختان سه‌بعدی (تنه با پوست درخت + تاج با بافت برگ)
  const trunks = new THREE.InstancedMesh(G.cyl, barkMaterial(), forestPos.length);
  crownMat = leafMaterial();
  if (crownMat && crownMat.color && crownMat.color.set) crownMat.color.set(currentSeason().tree);
  const crowns = new THREE.InstancedMesh(G.sphere, crownMat, forestPos.length);
  trunks.castShadow = crowns.castShadow = true;
  forestPos.forEach(([x, y], k) => {
    const wx = (x + 0.5) * T3 + (S.map[y][x].deco - 0.5) * 1.1;
    const wz = (y + 0.5) * T3 + (S.map[y][x].deco - 0.5) * 0.8;
    const sc = 0.8 + S.map[y][x].deco * 0.5;
    dummy.position.set(wx, 0.55 * sc, wz); dummy.scale.set(0.34 * sc, 1.1 * sc, 0.34 * sc);
    dummy.updateMatrix(); trunks.setMatrixAt(k, dummy.matrix);
    dummy.position.set(wx, 1.5 * sc, wz); dummy.scale.set(2.1 * sc, 1.7 * sc, 2.1 * sc);
    dummy.updateMatrix(); crowns.setMatrixAt(k, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  terrainGroup.add(trunks, crowns);

  // قله کوه‌ها
  for (const [x, y, d] of mtnPos) {
    const h = 2.2 + d * 2.3;
    const m = mesh(G.cone, seasonIdx(S.day) === 3 ? '#d9e4e0' : '#948b7c',
      (x + 0.5) * T3, h / 2, (y + 0.5) * T3, 4.6, h, 4.6, { flatShading: true });
    m.castShadow = true; m.receiveShadow = true;
    terrainGroup.add(m);
    if (seasonIdx(S.day) === 3) {
      const cap = mesh(G.cone, '#f3f7f5', (x + 0.5) * T3, h * 0.78, (y + 0.5) * T3, 1.8, h * 0.44, 1.8);
      terrainGroup.add(cap);
    }
  }

  // لبهٔ بیرونی بیابان
  const outer = box('#c2a678', N * T3 / 2, -0.62, N * T3 / 2, N * T3 + 140, 0.2, N * T3 + 140);
  outer.receiveShadow = true;
  terrainGroup.add(outer);
}

/* ---------- مش آدم سه‌بعدی ---------- */
const SKIN = ['#f0c5a0', '#e5b58e', '#d9a47c', '#f5d2b0'];
function makeHumanoid(color, opts = {}) {
  const g = new THREE.Group();
  const scale = opts.scale || 1;
  const skin = opts.skin || pick(SKIN);
  const hat = opts.hat !== undefined ? opts.hat : (Math.random() < 0.55 ? 'turban' : 'cap');
  const robeM = fabricMaterial(color);
  const skinM = skinMaterial(skin);
  const trouserM = mat('#3c2f24');
  const shoeM = mat('#2b211a');
  const beltM = mat(opts.belt || '#7a4a2a');
  const hairCol = pick(['#2b211a', '#4a3320', '#6e5638', '#3a3a3a', '#8a8a8a', '#d8d8d8']);
  const hairM = mat(hairCol);
  const irisM = mat(pick(['#3a2415', '#1c1c22', '#4a3220', '#2e4a38', '#24435a']));

  // تن‌پوش بلند با پروفیل لِیت و بافت پارچه (در نبود لِیت: استوانه مخروطی)
  const useLathe = G.robe !== G.taper;
  g.add(useLathe
    ? part(G.robe, robeM, 0, 0, 0, 1, 1, 1)
    : part(G.taper, robeM, 0, 0.92, 0, 0.62, 1.25, 0.5));
  // شانه‌ها و یقه
  g.add(part(G.ball, robeM, 0, 1.44, 0, 0.60, 0.30, 0.40));
  const collar = part(G.torus, fabricMaterial(shadeHex('#c9a227', 1)), 0, 1.545, 0, 0.36, 0.36, 0.55);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);
  // جلیقه تیره‌تر روی سینه (برای برخی)
  if (Math.random() < 0.45) g.add(part(G.box, fabricMaterial(shadeHex(color, 0.68)), 0, 1.23, 0.235, 0.30, 0.44, 0.055));
  // کمربند، سگک و کیسه
  g.add(part(G.cyl, beltM, 0, 0.86, 0, 0.56, 0.13, 0.56));
  g.add(part(G.box, mat('#c9a227'), 0, 0.86, 0.27, 0.14, 0.09, 0.04));
  if (Math.random() < 0.5) {
    g.add(part(G.box, beltM, 0.29, 0.73, 0.10, 0.11, 0.20, 0.17));
    g.add(part(G.box, mat('#5d3a20'), 0.29, 0.84, 0.10, 0.12, 0.05, 0.18));
  }

  // گردن و سر (با بافت پوست)
  g.add(part(G.cyl, skinM, 0, 1.60, 0, 0.17, 0.20, 0.17));
  g.add(part(G.head, skinM, 0, 1.76, 0, 0.42, 0.47, 0.43));
  // جزئیات صورت (سایه نمی‌اندازند تا سبک بمانند)
  const face = (m) => { m.castShadow = false; g.add(m); return m; };
  for (const sd of [-1, 1]) {
    face(part(G.ball, skinM, sd * 0.205, 1.75, 0, 0.06, 0.10, 0.08));      // گوش
    face(part(G.ball, mat('#f6f1e6'), sd * 0.088, 1.79, 0.185, 0.075, 0.055, 0.045)); // سفیدی چشم
    face(part(G.ball, irisM, sd * 0.088, 1.79, 0.218, 0.038, 0.038, 0.022));          // عنبیه
    const brow = face(part(G.box, hairM, sd * 0.09, 1.848, 0.195, 0.105, 0.028, 0.03)); // ابرو
    brow.rotation.z = -sd * 0.18;
  }
  const nose = face(part(G.cone, skinM, 0, 1.735, 0.225, 0.08, 0.14, 0.08)); // بینی
  nose.rotation.x = Math.PI / 2;
  // ریش و سبيل یا دهان
  const wantBeard = hat !== 'scarf' && Math.random() < 0.38;
  if (wantBeard) {
    g.add(part(G.ball, hairM, 0, 1.625, 0.07, 0.34, 0.32, 0.34));
    if (Math.random() < 0.5) {
      const tuft = part(G.cone, hairM, 0, 1.52, 0.13, 0.16, 0.24, 0.16);
      tuft.rotation.x = Math.PI;
      g.add(tuft);
    }
    face(part(G.box, hairM, 0, 1.688, 0.215, 0.13, 0.035, 0.03));
  } else {
    face(part(G.box, mat('#9b5a4a'), 0, 1.665, 0.21, 0.095, 0.022, 0.025));
    if (Math.random() < 0.4) face(part(G.box, hairM, 0, 1.692, 0.212, 0.12, 0.03, 0.028));
  }

  // عمامه لایه‌لایه / کلاه / روسری با بافت پارچه
  if (hat === 'turban') {
    const hatCol = opts.hatColor || pick(['#f5f1e6', '#efe6d0', '#e8dcc0', '#d9c9a8', '#f2ead8']);
    const hatM = fabricMaterial(hatCol);
    g.add(part(G.ball, hatM, 0, 1.94, 0, 0.50, 0.30, 0.50));
    const w1 = part(G.torus, hatM, 0, 1.885, 0, 0.48, 0.48, 0.55); w1.rotation.x = Math.PI / 2; g.add(w1);
    const w2 = part(G.torus, hatM, 0, 1.97, 0.01, 0.42, 0.42, 0.5); w2.rotation.x = Math.PI / 2; g.add(w2);
    g.add(part(G.ball, hatM, 0.04, 2.06, -0.03, 0.16, 0.13, 0.16));
    const tail = part(G.box, hatM, 0, 1.70, -0.23, 0.17, 0.36, 0.05);
    tail.rotation.x = 0.15;
    g.add(tail);
  } else if (hat === 'cap') {
    const hatCol = opts.hatColor || pick(['#244b5a', '#5a2e2e', '#2e4a2e', '#4a3a5a', '#6b4a22']);
    const capM = fabricMaterial(hatCol);
    g.add(part(G.dome, capM, 0, 1.88, 0, 0.47, 0.27, 0.47));
    g.add(part(G.cyl, capM, 0, 1.87, 0, 0.48, 0.07, 0.48));
    g.add(part(G.ball, capM, 0, 2.02, 0, 0.08, 0.08, 0.08));
    for (const sd of [-1, 1]) g.add(part(G.box, hairM, sd * 0.20, 1.81, -0.02, 0.06, 0.17, 0.16));
  } else if (hat === 'scarf') {
    const scarfCol = opts.hatColor || pick(['#8e3b5e', '#20639b', '#7a4a8b', '#b5533c', '#2e7d6b', '#5a4632']);
    const scarfM = fabricMaterial(scarfCol);
    g.add(part(G.dome, scarfM, 0, 1.90, -0.02, 0.53, 0.35, 0.53));
    const band = part(G.torus, fabricMaterial(shadeHex(scarfCol, 0.78)), 0, 1.90, -0.01, 0.46, 0.46, 0.4);
    band.rotation.x = Math.PI / 2;
    g.add(band);
    const back = part(G.box, scarfM, 0, 1.60, -0.21, 0.36, 0.54, 0.06);
    back.rotation.x = -0.08;
    g.add(back);
    for (const sd of [-1, 1]) g.add(part(G.box, scarfM, sd * 0.21, 1.64, 0.03, 0.07, 0.44, 0.21));
  }

  // دست‌ها: آستین گشاد + سرآستین + ساعد برهنه + دست و انگشت شست (محور از شانه)
  let leftArm = null, rightArm = null;
  for (const sd of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sd * 0.33, 1.44, 0);
    pivot.rotation.z = sd * 0.06;
    pivot.add(part(G.taper, robeM, 0, -0.15, 0, 0.21, 0.32, 0.21));
    pivot.add(part(G.cyl, beltM, 0, -0.30, 0, 0.22, 0.055, 0.22));
    pivot.add(part(G.cyl, skinM, 0, -0.43, 0.01, 0.115, 0.24, 0.115));
    pivot.add(part(G.ball, skinM, 0, -0.60, 0.02, 0.13, 0.16, 0.13));
    pivot.add(part(G.ball, skinM, -sd * 0.055, -0.62, 0.08, 0.06, 0.09, 0.06));
    g.add(pivot);
    if (sd < 0) leftArm = pivot; else rightArm = pivot;
  }
  // پاها: شلوار + کفش با پنجه (محور از ران)
  let leftLeg = null, rightLeg = null;
  for (const sd of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sd * 0.13, 0.58, 0);
    pivot.add(part(G.taper, trouserM, 0, -0.24, 0, 0.18, 0.48, 0.18));
    pivot.add(part(G.box, shoeM, 0, -0.52, 0.05, 0.17, 0.09, 0.31));
    pivot.add(part(G.ball, shoeM, 0, -0.53, 0.20, 0.16, 0.09, 0.13));
    g.add(pivot);
    if (sd < 0) leftLeg = pivot; else rightLeg = pivot;
  }

  // ابزار پیشه
  if (opts.tool === 'farm') {
    g.add(part(G.box, mat('#8b5e3c'), 0.46, 0.75, 0.1, 0.06, 1.1, 0.06));
    g.add(part(G.box, mat('#7d7d7d'), 0.46, 0.22, 0.16, 0.16, 0.05, 0.10));
  }
  if (opts.tool === 'staff') {
    g.add(part(G.box, mat('#6b4423'), 0.44, 0.85, 0.1, 0.06, 1.7, 0.06));
    g.add(part(G.ball, mat('#c9a227'), 0.44, 1.74, 0.1, 0.11, 0.11, 0.11));
  }

  // بهینه‌سازی: فقط تن‌پوش و سر سایه می‌اندازند (اجزای ریز صورت/دست سایه ندارند)
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  if (g.children[0]) g.children[0].castShadow = true;
  g.traverse(o => { if (o.isMesh && o.geometry === G.head) o.castShadow = true; });

  g.scale.setScalar(scale);
  g.userData = { leftArm, rightArm, leftLeg, rightLeg, phase: Math.random() * 6.28, lastX: 0, lastZ: 0 };
  return g;
}

/* ---------- مش ساختمان‌های سه‌بعدی ---------- */
function makeBuilding(type) {
  const g = new THREE.Group();
  const T = T3;
  const cream = '#e7d5ae', brick = '#c8a16a', wood = '#6b4a2e', turq = '#2a9d8f';
  g.add(box('#cdb994', 0, 0.07, 0, T * 0.94, 0.14, T * 0.94)); // پی

  if (type === 'house') {
    g.add(box(cream, 0, 1.05, 0, 3.0, 1.9, 3.0));
    g.add(box('#d9bd8b', 0, 2.06, 0, 3.25, 0.22, 3.25));
    g.add(box('#c6a675', 0, 2.2, 0, 2.85, 0.12, 2.85));
    archDoor(g, 0, 0.14, 1.52);
    g.add(box('#6fb4c9', -0.9, 1.3, 1.52, 0.55, 0.55, 0.08));
    g.add(box('#6fb4c9', 0.9, 1.3, 1.52, 0.55, 0.55, 0.08));
    g.add(box(wood, -0.9, 1.3, 1.57, 0.07, 0.55, 0.03));
  } else if (type === 'farm') {
    g.add(box('#8f6235', 0, 0.16, 0, 3.7, 0.2, 3.7));
    const winter = seasonIdx(S.day) === 3;
    for (let i = -1; i <= 1; i++) {
      g.add(box('#6d4728', i * 1.1, 0.28, 0, 0.14, 0.06, 3.5));
      for (let j = -1; j <= 1; j++) {
        g.add(cone(winter ? '#dfe7e0' : '#6fa43e', i * 1.1, 0.55, j * 1.1, 0.24, 0.75));
        if (!winter) g.add(mesh(G.sphere, '#e9c46a', i * 1.1, 0.92, j * 1.1, 0.16, 0.22, 0.16));
      }
    }
  } else if (type === 'ab_anbar') {
    g.add(cyl('#cfb88d', 0, 0.5, 0, 1.65, 0.95));
    dome('#d8c29a', 0, 0.98, 0, 1.6, 0.65);
    g.add(cyl('#1d7a78', 0, 1.05, 0, 0.55, 0.12));
  } else if (type === 'qanat') {
    g.add(cyl('#cbb48c', 0, 0.35, 0, 1.35, 0.6));
    g.add(cyl('#3aa0c4', 0, 0.65, 0, 1.05, 0.08));
    g.add(box('#bfa47c', 1.3, 0.2, 0, 1.1, 0.25, 0.4));
    g.add(box('#bfa47c', -1.3, 0.2, 0, 1.1, 0.25, 0.4));
  } else if (type === 'badgir') {
    g.add(box('#d9bd8e', 0, 1.55, 0, 2.5, 3.0, 2.5));
    g.add(box('#c4a271', 0, 3.12, 0, 2.7, 0.25, 2.7));
    for (let i = -1; i <= 1; i++) {
      g.add(box('#d4b685', i * 0.78, 3.62, 0, 0.5, 0.9, 2.3));
      g.add(box('#5c412a', i * 0.78, 3.68, 1.17, 0.3, 0.72, 0.05));
    }
    archDoor(g, 0, 0.14, 1.27, 0.75, 1.35);
  } else if (type === 'mosque') {
    g.add(box('#eee0c2', 0, 1.1, 0, 3.4, 2.0, 3.4));
    dome(turq, 0, 2.1, 0, 1.45, 1.55);
    g.add(mesh(G.cyl, '#d4a017', 0, 3.7, 0, 0.08, 0.6, 0.08));
    archDoor(g, 0, 0.14, 1.73, 1.1, 1.7, turq);
    for (const sx of [-1.45, 1.45]) {
      g.add(cyl('#eee0c2', sx, 2.15, -1.1, 0.28, 4.1));
      dome(turq, sx, 4.2, -1.1, 0.34, 0.6);
    }
  } else if (type === 'bazaar' || type === 'caravanserai') {
    g.add(box('#d8c39e', 0, 0.9, -0.8, 3.5, 1.6, 1.4));
    const awns = ['#c1121f', '#f4a261', turq];
    for (let i = 0; i < 3; i++) {
      const x = -1.1 + i * 1.1;
      g.add(box('#9e7c52', x, 0.75, 0.85, 0.1, 1.3, 0.1));
      g.add(box('#9e7c52', x, 0.75, 1.75, 0.1, 1.3, 0.1));
      g.add(box(awns[i], x, 1.45, 1.3, 1.05, 0.14, 1.1));
      g.add(box('#8d6847', x, 0.45, 1.3, 0.85, 0.65, 0.7));
    }
    if (type === 'caravanserai') {
      g.add(box('#d8c39e', 0, 1.4, -1.45, 3.7, 2.5, 0.5));
      dome('#d4a017', 0, 2.65, -1.45, 0.75, 0.7);
      archDoor(g, 0, 0.14, -1.18, 1.0, 1.6);
    }
  } else if (type === 'qahvehkhane') {
    g.add(box('#e0c8a0', 0, 0.95, -0.4, 3.4, 1.7, 2.5));
    g.add(box('#a44a3f', 0, 1.88, -0.4, 3.7, 0.22, 2.8));
    g.add(box('#b23a48', 0, 0.24, 1.3, 3.0, 0.1, 1.2)); // فرش
    for (const x of [-1.0, 1.0]) g.add(cyl('#d4a017', x, 0.5, 1.3, 0.28, 0.45)); // سماور/چراغ
    archDoor(g, 0, 0.14, 0.87, 1.0, 1.4);
    g.add(mesh(G.sphere, '#ffd166', 0, 1.9, 1.25, 0.22, 0.22, 0.22, { emissive: '#ffaa00' }));
  } else if (type === 'school' || type === 'workshop') {
    g.add(box(cream, 0, 1.1, 0, 3.2, 2.0, 3.2));
    dome(type === 'school' ? turq : '#b56576', 0, 2.1, 0, 1.15, 0.85);
    archDoor(g, 0, 0.14, 1.62);
    g.add(box('#6fb4c9', -1.0, 1.25, 1.62, 0.5, 0.5, 0.07));
    g.add(box('#6fb4c9', 1.0, 1.25, 1.62, 0.5, 0.5, 0.07));
  } else if (type === 'woodcutter' || type === 'quarry') {
    g.add(box('#c9b38c', 0, 0.45, -0.6, 2.4, 0.8, 1.8));
    g.add(box('#8b5e3c', -0.7, 0.3, 1.1, 1.2, 0.5, 0.6));
    if (type === 'quarry') {
      for (const [x, z, s] of [[0.6, 1.3, 0.55], [1.3, 0.9, 0.38], [-1.4, 1.2, 0.42]])
        g.add(mesh(G.dome, '#9a9386', x, 0.2, z, s * 2, s, s * 2, { flatShading: true }));
    } else {
      g.add(cone('#5f8a4a', 1.2, 1.1, -1.1, 0.7, 2.2));
    }
  } else if (type === 'mill') {
    g.add(cyl('#d8c49b', 0, 1.3, 0, 1.15, 2.5));
    cone('#a44a3f', 0, 3.0, 0, 1.3, 0.9);
    const rotor = new THREE.Group(); rotor.position.set(0, 1.9, 1.2);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Group(); blade.rotation.z = i * Math.PI / 2;
      blade.add(box('#8b5e3c', 0, 0.85, 0, 0.16, 1.7, 0.08));
      blade.add(box('#efe3c8', 0.28, 0.95, 0, 0.45, 1.3, 0.04));
      rotor.add(blade);
    }
    g.add(rotor); g.userData.rotor = rotor;
  } else if (type === 'garden') {
    g.add(box('#5f8a4a', 0, 0.16, 0, 3.7, 0.2, 3.7));
    for (const [x, z] of [[-1, -1], [1, -0.7], [0, 1.1]]) {
      g.add(cyl('#6b4b30', x, 0.7, z, 0.14, 1.1));
      g.add(mesh(G.sphere, currentSeason().tree, x, 1.6, z, 1.5, 1.3, 1.5));
      g.add(mesh(G.sphere, '#f4a261', x + 0.4, 1.7, z + 0.3, 0.25, 0.25, 0.25));
    }
  } else if (type === 'wall') {
    g.add(box('#b8a480', 0, 0.9, 0, T * 0.98, 1.7, 1.0));
    for (let i = -1; i <= 1; i++) g.add(box('#d6c39e', i * 1.2, 1.85, 0, 0.55, 0.32, 1.07));
  } else if (type === 'tower') {
    g.add(cyl('#cbb58e', 0, 1.7, 0, 1.25, 3.4));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      g.add(box('#e3d2ad', Math.cos(a) * 1.15, 3.5, Math.sin(a) * 1.15, 0.5, 0.35, 0.5));
    }
    dome(turq, 0, 3.4, 0, 1.15, 0.7);
    archDoor(g, 0, 0.14, 1.25, 0.65, 1.3);
  } else if (type === 'zurkhane') {
    g.add(cyl('#d4b88a', 0, 1.1, 0, 1.6, 2.1));
    dome('#8d5524', 0, 2.15, 0, 1.65, 1.0);
    archDoor(g, 0, 0.14, 1.6, 0.9, 1.5);
    g.add(box('#d4a017', 0, 1.4, -1.65, 0.1, 1.0, 0.1));
  } else if (type === 'chaparkhane') {
    g.add(box('#ddc8a0', 0, 1.0, 0, 3.0, 1.8, 2.6));
    g.add(box('#b23a48', 0, 2.0, 0, 3.4, 0.25, 3.0));
    g.add(box('#6b4a2e', 0, 0.8, 1.55, 1.6, 0.15, 0.9)); // تخت روان چاپار
    archDoor(g, 0, 0.14, 1.32, 0.9, 1.4);
  }
  return g;
}

/* ---------- شتر و راهزن ---------- */
function makeCamel() {
  const g = new THREE.Group();
  g.add(box('#c89b62', 0, 1.05, 0, 1.9, 0.8, 0.75));
  g.add(mesh(G.sphere, '#b3864f', 0, 1.55, 0, 0.75, 0.7, 0.65));
  g.add(cyl('#c89b62', 0.95, 1.6, 0, 0.18, 1.0));
  g.add(box('#c89b62', 1.12, 2.05, 0, 0.45, 0.32, 0.32));
  for (const [x, z] of [[-0.65, -0.25], [-0.65, 0.25], [0.65, -0.25], [0.65, 0.25]])
    g.add(cyl('#b3864f', x, 0.42, z, 0.1, 0.85));
  return g;
}

/* ---------- همگام‌سازی دنیا ---------- */
function syncWorld() {
  if (!S) return;
  if (lastWorld !== S) {
    buildTerrain();
    buildingGroup.clear(); citizenGroup.clear();
    buildingMeshes.clear(); citizenMeshes.clear();
    fxGroup.clear();
    // برف/گرد و غبار سه‌بعدی
    const cnt = 220, arr = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      arr[i * 3] = Math.random() * GAME.GRID * T3;
      arr[i * 3 + 1] = Math.random() * 16 + 0.5;
      arr[i * 3 + 2] = Math.random() * GAME.GRID * T3;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    snowPoints = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.42, transparent: true, opacity: 0.85 }));
    fxGroup.add(snowPoints);
    snowPos = arr;
    // حلقهٔ انتخاب
    selectRing = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.09, 8, 32), mat('#e9c46a', { emissive: '#a67c00' }));
    selectRing.rotation.x = -Math.PI / 2; selectRing.position.y = 0.16;
    selectRing.visible = false; fxGroup.add(selectRing);
    auraRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 8, 40), mat('#4fc3f7', { transparent: true, opacity: 0.7 }));
    auraRing.rotation.x = -Math.PI / 2; auraRing.position.y = 0.18; auraRing.visible = false;
    fxGroup.add(auraRing);
    lastWorld = S;
  }

  // ساختمان‌ها
  const want = new Set(S.buildings.map(b => b.id));
  for (const [id, g] of buildingMeshes) if (!want.has(id)) { buildingGroup.remove(g); buildingMeshes.delete(id); }
  for (const b of S.buildings) if (!buildingMeshes.has(b.id)) {
    const g = makeBuilding(b.type);
    g.position.set((b.x + 0.5) * T3, 0, (b.y + 0.5) * T3);
    buildingGroup.add(g); buildingMeshes.set(b.id, g);
  }
  for (const b of S.buildings) {
    const g = buildingMeshes.get(b.id);
    if (g.userData.rotor) g.userData.rotor.rotation.z += 0.03;
  }

  // شهروندان با مش سه‌بعدی
  const alive = new Set(S.citizens.map(c => c.id));
  for (const [id, g] of citizenMeshes) if (!alive.has(id)) { citizenGroup.remove(g); citizenMeshes.delete(id); }
  for (const c of S.citizens) if (!citizenMeshes.has(c.id)) {
    const isFarmer = c.workId && (S.buildings.find(b => b.id === c.workId) || {}).type === 'farm';
    const g = makeHumanoid(c.color, {
      scale: 0.82 + (60 - Math.min(60, c.age)) * 0.004,
      hat: Math.random() < 0.5 ? 'turban' : (Math.random() < 0.6 ? 'scarf' : 'cap'),
      tool: isFarmer ? 'farm' : undefined
    });
    g.position.set(toW(c.x), 0, toW(c.y));
    citizenGroup.add(g); citizenMeshes.set(c.id, g);
  }
  for (const c of S.citizens) {
    const g = citizenMeshes.get(c.id), u = g.userData;
    const wx = toW(c.x), wz = toW(c.y);
    g.position.set(wx, 0, wz);
    const dx = wx - u.lastX, dz = wz - u.lastZ;
    const speed = Math.hypot(dx, dz);
    if (speed > 0.002) g.rotation.y = Math.atan2(dx, dz);
    u.lastX = wx; u.lastZ = wz;
    u.phase += 0.12 + speed * 2.2;
    const swing = Math.min(0.6, 0.06 + speed * 2.5) * Math.sin(u.phase);
    u.leftLeg.rotation.x = swing; u.rightLeg.rotation.x = -swing;
    u.leftArm.rotation.x = -swing * 0.7; u.rightArm.rotation.x = swing * 0.7;
  }

  // بازیکن (نمای سوم‌شخص)
  if (!citizenMeshes.has('__player')) {
    const pg = makeHumanoid('#1d3557', { hat: 'turban', hatColor: '#e9c46a', belt: '#d4a017', tool: 'staff', scale: 1.08 });
    citizenGroup.add(pg); citizenMeshes.set('__player', pg);
  }
  const pm = citizenMeshes.get('__player');
  pm.visible = !UI.walk;
  pm.position.set(toW(UI.player.x), 0, toW(UI.player.y));
  pm.userData.phase += 0.1;
  pm.userData.leftLeg.rotation.x = Math.sin(pm.userData.phase) * 0.15;
  pm.userData.rightLeg.rotation.x = -Math.sin(pm.userData.phase) * 0.15;

  // کاروان شتران
  const camels = fxGroup.getObjectByName('camels');
  const bz = S.buildings.find(b => b.type === 'bazaar' || b.type === 'caravanserai');
  if (S.caravan && S.caravan.active && bz) {
    if (!camels) {
      const cg = new THREE.Group(); cg.name = 'camels';
      for (let i = 0; i < 3; i++) { const c = makeCamel(); c.position.set(i * 2.3, 0, i * 0.6); cg.add(c); }
      fxGroup.add(cg);
    }
    camels.visible = true;
    camels.position.set((bz.x + 1.4) * T3, 0, (bz.y + 1.4) * T3);
  } else if (camels) camels.visible = false;

  // راهزنان
  const raiders = fxGroup.getObjectByName('raiders');
  if (S.raidWarning) {
    if (!raiders) {
      const rg = new THREE.Group(); rg.name = 'raiders';
      for (let i = 0; i < 4; i++) {
        const h = makeHumanoid('#7a1f28', { hat: 'cap', hatColor: '#4a1017' });
        h.position.set(-i * 1.8, 0, i * 1.5);
        rg.add(h);
      }
      fxGroup.add(rg);
    }
    raiders.visible = true;
    raiders.position.set(27 * T3, 0, 22 * T3);
  } else if (raiders) raiders.visible = false;

  // حلقهٔ انتخاب و پیش‌نمایش
  const sel = UI.selected ? S.buildings.find(b => b.id === UI.selected) : null;
  selectRing.visible = !!sel;
  if (sel) {
    selectRing.position.set((sel.x + 0.5) * T3, 0.18, (sel.y + 0.5) * T3);
    const aura = BUILDINGS[sel.type].aura;
    auraRing.visible = !!aura;
    if (aura) { auraRing.scale.setScalar(aura.radius * T3); auraRing.position.copy(selectRing.position); }
  } else auraRing.visible = false;
  updatePreview();
  updateAtmosphere();
}

function updatePreview() {
  const gx = Math.floor(mouseWorld.x / GAME.TILE), gy = Math.floor(mouseWorld.y / GAME.TILE);
  const tile = tileAt(gx, gy);
  const active = !!(tile && !UI.walk && UI.buildType && UI.tool === 'build');
  const cost = active ? buildingCost(UI.buildType) : null;
  const ok = active && TERRAIN[tile.t].buildable && !tile.b && canAfford(cost);
  const key = active ? `${UI.buildType}:${gx}:${gy}:${ok}` : '';
  if (key === previewKey) return;
  previewKey = key;
  if (previewMesh) { fxGroup.remove(previewMesh); previewMesh = null; }
  if (!active) { auraRing.visible = false; return; }
  const ghost = makeBuilding(UI.buildType);
  ghost.traverse(o => {
    if (o.isMesh) { o.material = mat(ok ? '#66d9a0' : '#ff6b6b', { transparent: true, opacity: 0.52 }); o.castShadow = false; }
  });
  ghost.position.set((gx + 0.5) * T3, 0.06, (gy + 0.5) * T3);
  fxGroup.add(ghost); previewMesh = ghost;
  const aura = BUILDINGS[UI.buildType].aura;
  auraRing.visible = !!aura;
  if (aura) { auraRing.scale.setScalar(aura.radius * T3); auraRing.position.set((gx + 0.5) * T3, 0.18, (gy + 0.5) * T3); }
}

function updateAtmosphere() {
  const sIdx = seasonIdx(S.day);
  const se = SEASONS[sIdx];
  scene.fog.color.set(sIdx === 3 ? '#dbe7ec' : sIdx === 2 ? '#e8d7bd' : sIdx === 0 ? '#d9ebdf' : '#dcebf0');
  scene.background.copy(scene.fog.color);
  const phase = (dayAccum / GAME.DAY_MS) % 1;   // 0..1 روز
  const ang = phase * Math.PI * 2 - Math.PI / 2;
  const elev = Math.max(0.12, Math.sin(phase * Math.PI));
  const radius = 75;
  sun.position.set(60 + Math.cos(ang) * radius, elev * 70 + 12, 60 + Math.sin(ang) * radius * 0.5);
  sun.target.position.set(UI.camX / GAME.TILE * T3, 0, UI.camY / GAME.TILE * T3);
  const night = elev < 0.35 ? 1 - elev / 0.35 : 0;
  sun.intensity = 1.25 * (1 - night * 0.8);
  sun.color.setHex(night > 0.45 ? 0xffb27a : 0xfff2d6);
  hemi.intensity = 0.75 * (1 - night * 0.65);
  if (crownMat) crownMat.color.set(se.tree);
  // ته‌رنگ فصلی زمین (زمستان برفی، پاییز گرم)
  try {
    const tint = sIdx === 3 ? '#dfe9e6' : sIdx === 2 ? '#eed09e' : '#ffffff';
    for (const tp of ['grass', 'fertile', 'forest', 'desert', 'mountain']) {
      const gm = groundMaterial(tp);
      if (gm && gm.color && gm.color.set) gm.color.set(tint);
    }
  } catch (e) {}
  if (snowPoints) {
    snowPoints.material.color.set(sIdx === 3 ? '#ffffff' : sIdx === 0 ? '#ffd7e6' : sIdx === 2 ? '#e8a65a' : '#ffe6a0');
    snowPoints.material.size = sIdx === 3 ? 0.45 : 0.28;
  }
  if (snowPos) {
    const spd = sIdx === 3 ? 0.07 : 0.045;
    for (let i = 0; i < snowPos.length; i += 3) {
      snowPos[i + 1] -= spd;
      snowPos[i] += Math.sin(performance.now() / 900 + i) * 0.015;
      if (snowPos[i + 1] < 0.2) { snowPos[i + 1] = 16; snowPos[i] = Math.random() * GAME.GRID * T3; }
    }
    snowPoints.geometry.attributes.position.needsUpdate = true;
  }
}

/* ---------- دوربین ---------- */
function updateCamera(dt) {
  if (UI.yaw === undefined) { UI.yaw = 0.72; UI.pitch = 0.92; UI.dist = 78; }
  if (UI.walk) {
    const p = UI.player;
    camera.position.set(toW(p.x), 1.75, toW(p.y));
    const look = new THREE.Vector3(
      camera.position.x - Math.sin(UI.yaw) * Math.cos(UI.pitch),
      camera.position.y + Math.sin(UI.pitch),
      camera.position.z - Math.cos(UI.yaw) * Math.cos(UI.pitch)
    );
    camera.lookAt(look);
    UI.camX = p.x; UI.camY = p.y;
  } else {
    const tx = toW(UI.camX), tz = toW(UI.camY);
    const d = UI.dist, cp = Math.cos(UI.pitch);
    camera.position.set(tx + Math.sin(UI.yaw) * cp * d, Math.sin(UI.pitch) * d + 4, tz + Math.cos(UI.yaw) * cp * d);
    camera.lookAt(tx, 0.8, tz);
  }
}

/* ---------- رندر ---------- */
function render() {
  if (!S || (!renderer && !ctx2d)) return;
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastRenderT) / 1000);
  lastRenderT = now;
  if (!use2D) syncWorld();
  updateCamera(dt);
  updateAtmosphere();
  if (use2D) render2D();
  else renderer.render(scene, camera);
}

/* ---------- رویدادهای موس و کیبورد ---------- */
function groundHit(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  pointerNDC.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointerNDC, camera);
  const out = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, out)) return null;
  const x = Math.floor(out.x / T3), y = Math.floor(out.z / T3);
  if (x < 0 || y < 0 || x >= GAME.GRID || y >= GAME.GRID) return null;
  return { x, y, w: out };
}
let drag3D = null;

function canvasEvents() {
  canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    UI.buildType = null; UI.tool = 'inspect'; updateUI();
  });
  canvas.addEventListener('mousedown', e => {
    if (e.button !== 0 && e.button !== 2) return;
    drag3D = { button: e.button, sx: e.clientX, sy: e.clientY, moved: false,
      yaw: UI.yaw, pitch: UI.pitch, camX: UI.camX, camY: UI.camY };
  });
  window.addEventListener('mousemove', e => {
    const hit = groundHit(e.clientX, e.clientY);
    if (hit) mouseWorld = { x: (hit.x + 0.5) * GAME.TILE, y: (hit.y + 0.5) * GAME.TILE };
    if (!drag3D || !S) return;
    const dx = e.clientX - drag3D.sx, dy = e.clientY - drag3D.sy;
    if (Math.hypot(dx, dy) > 4) drag3D.moved = true;
    if (!drag3D.moved) return;
    if (UI.walk) {
      UI.yaw = drag3D.yaw - dx * 0.006;
      UI.pitch = clamp(drag3D.pitch - dy * 0.005, -0.45, 0.85);
    } else if (drag3D.button === 2) {
      UI.yaw = drag3D.yaw - dx * 0.008;
      UI.pitch = clamp(drag3D.pitch + dy * 0.005, 0.32, 1.42);
    } else {
      const k = UI.dist / 85;
      const a = UI.yaw + Math.PI / 2;
      UI.camX = clamp(drag3D.camX - (Math.cos(a) * dx + Math.sin(a) * dy) * k * GAME.TILE / T3,
        0, GAME.GRID * GAME.TILE);
      UI.camY = clamp(drag3D.camY - (Math.sin(a) * dx - Math.cos(a) * dy) * k * GAME.TILE / T3,
        0, GAME.GRID * GAME.TILE);
    }
  });
  window.addEventListener('mouseup', e => {
    if (!drag3D || !S) return;
    const moved = drag3D.moved, btn = drag3D.button;
    drag3D = null;
    if (btn === 2) {
      if (!moved) { UI.buildType = null; UI.tool = 'inspect'; updateUI(); }
      return;
    }
    if (moved || UI.walk) return;
    const hit = groundHit(e.clientX, e.clientY);
    if (!hit) return;
    const tile = tileAt(hit.x, hit.y);
    if (!tile) return;
    const b = tile.b ? S.buildings.find(v => v.id === tile.b) : null;
    if (UI.tool === 'build' && UI.buildType) {
      if (b) { toast('این خانه اشغال است!'); return; }
      if (!TERRAIN[tile.t].buildable) { toast('این زمین قابل ساخت نیست!'); return; }
      placeBuilding(UI.buildType, hit.x, hit.y, 'player');
      updateUI();
    } else if (UI.tool === 'demolish') {
      if (b && b.owner === 'player') { demolish(b); updateUI(); }
      else if (b) toast('این ملک متعلق به یک شهروند است؛ بدون توافق قابل تخریب نیست!', 3000);
    } else if (b) {
      UI.selected = b.id; showInfo(b);
      if (b.type === 'bazaar' || b.type === 'caravanserai') openTrade();
    } else {
      UI.selected = null; $('info-panel').classList.add('hidden');
    }
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (UI.walk) return;
    UI.dist = clamp(UI.dist * (e.deltaY > 0 ? 1.1 : 0.9), 24, 155);
  }, { passive: false });
  window.addEventListener('keydown', e => {
    if (!S) return;
    if (e.key === 'q' || e.key === 'Q') UI.yaw -= 0.12;
    if (e.key === 'e' && !UI.walk) UI.yaw += 0.12;
  });
}


/* ---------- رندر جایگزین سه‌بعدی (Canvas 2D) وقتی WebGL در دسترس نیست ---------- */
const _pv = new THREE.Vector3();
function proj(wx, wy, wz) {
  _pv.set(wx, wy, wz).project(camera);
  return { x: (_pv.x * 0.5 + 0.5) * CW, y: (-_pv.y * 0.5 + 0.5) * CH, z: _pv.z };
}
function poly2D(pts, fill, stroke) {
  ctx2d.beginPath();
  ctx2d.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx2d.lineTo(pts[i].x, pts[i].y);
  ctx2d.closePath();
  if (fill) { ctx2d.fillStyle = fill; ctx2d.fill(); }
  if (stroke) { ctx2d.strokeStyle = stroke; ctx2d.lineWidth = 0.7; ctx2d.stroke(); }
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return `rgb(${r},${g},${b})`;
}
function drawBox3D(cx, cz, w, d, h, col) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const b = [proj(x0, 0, z0), proj(x1, 0, z0), proj(x1, 0, z1), proj(x0, 0, z1)];
  const t = [proj(x0, h, z0), proj(x1, h, z0), proj(x1, h, z1), proj(x0, h, z1)];
  const sides = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    sides.push({ pts: [b[i], b[j], t[j], t[i]], depth: (b[i].z + b[j].z) / 2, k: i % 2 ? 0.72 : 0.86 });
  }
  sides.sort((a, b2) => b2.depth - a.depth);
  for (const f of sides) poly2D(f.pts, shade(col, f.k), 'rgba(0,0,0,.12)');
  poly2D(t, shade(col, 1.08), 'rgba(0,0,0,.18)');
  return t;
}
function drawDome2D(cx, y, cz, r, h, col) {
  const p = proj(cx, y, cz), q = proj(cx + r, y, cz), u = proj(cx, y + h, cz);
  const rx = Math.max(2, Math.abs(q.x - p.x)), ry = Math.max(2, Math.abs(u.y - p.y));
  ctx2d.beginPath();
  ctx2d.ellipse(p.x, p.y - ry * 0.2, rx, ry, 0, Math.PI, 0);
  ctx2d.closePath();
  ctx2d.fillStyle = col; ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(0,0,0,.25)'; ctx2d.lineWidth = 1; ctx2d.stroke();
}
function drawPerson2D(wx, wz, color, scale, turban, phase) {
  const b = proj(wx, 0, wz), h = proj(wx, 1.95 * scale, wz);
  const ph = Math.abs(h.y - b.y);
  if (ph < 2 || ph > 400) return;
  const w = ph * 0.26;
  ctx2d.fillStyle = 'rgba(0,0,0,.2)';
  ctx2d.beginPath(); ctx2d.ellipse(b.x, b.y, w * 0.9, w * 0.35, 0, 0, 7); ctx2d.fill();
  const sw = Math.sin(phase) * ph * 0.08;
  // پاها
  ctx2d.strokeStyle = '#3c2f24'; ctx2d.lineWidth = Math.max(1.2, w * 0.22);
  ctx2d.beginPath();
  ctx2d.moveTo(b.x - w * 0.25, b.y - ph * 0.3); ctx2d.lineTo(b.x - w * 0.28 + sw, b.y);
  ctx2d.moveTo(b.x + w * 0.25, b.y - ph * 0.3); ctx2d.lineTo(b.x + w * 0.28 - sw, b.y);
  ctx2d.stroke();
  // تن‌پوش
  ctx2d.beginPath();
  ctx2d.moveTo(b.x - w * 0.45, b.y - ph * 0.32);
  ctx2d.lineTo(b.x + w * 0.45, b.y - ph * 0.32);
  ctx2d.lineTo(b.x + w * 0.32, b.y - ph * 0.78);
  ctx2d.lineTo(b.x - w * 0.32, b.y - ph * 0.78);
  ctx2d.closePath();
  ctx2d.fillStyle = color; ctx2d.fill();
  // دست‌ها
  ctx2d.strokeStyle = color; ctx2d.lineWidth = Math.max(1.2, w * 0.2);
  ctx2d.beginPath();
  ctx2d.moveTo(b.x - w * 0.32, b.y - ph * 0.72); ctx2d.lineTo(b.x - w * 0.55 - sw * 0.5, b.y - ph * 0.42);
  ctx2d.moveTo(b.x + w * 0.32, b.y - ph * 0.72); ctx2d.lineTo(b.x + w * 0.55 + sw * 0.5, b.y - ph * 0.42);
  ctx2d.stroke();
  // سر و عمامه
  const hy = b.y - ph * 0.87;
  ctx2d.beginPath(); ctx2d.arc(b.x, hy, w * 0.3, 0, 7);
  ctx2d.fillStyle = '#ecc4a0'; ctx2d.fill();
  if (turban) {
    ctx2d.beginPath(); ctx2d.ellipse(b.x, hy - w * 0.22, w * 0.38, w * 0.18, 0, 0, 7);
    ctx2d.fillStyle = '#f5f1e6'; ctx2d.fill();
  }
}
function render2D() {
  const c = ctx2d, N = GAME.GRID;
  const se = SEASONS[seasonIdx(S.day)];
  const phase = (dayAccum / GAME.DAY_MS) % 1;
  const night = phase > 0.8 ? (phase - 0.8) / 0.2 : 0;
  const grad = c.createLinearGradient(0, 0, 0, CH);
  grad.addColorStop(0, night > 0.4 ? '#24344f' : (seasonIdx(S.day) === 3 ? '#c5d8e2' : '#9fd0e6'));
  grad.addColorStop(1, seasonIdx(S.day) === 3 ? '#e6eef0' : '#e9dcc0');
  c.fillStyle = grad; c.fillRect(0, 0, CW, CH);
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const cp = new THREE.Vector3(camera.position.x, camera.position.y, camera.position.z);

  // زمین (از دور به نزدیک)
  const tiles = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = proj((x + 0.5) * T3, 0, (y + 0.5) * T3);
    if (p.x < -120 || p.x > CW + 120 || p.y < -120 || p.y > CH + 120) continue;
    tiles.push({ x, y, p, d: Math.hypot((x + 0.5) * T3 - cp.x, (y + 0.5) * T3 - cp.z) });
  }
  tiles.sort((a, b) => b.d - a.d);
  for (const t of tiles) {
    const td = S.map[t.y][t.x], x = t.x * T3, z = t.y * T3;
    const col = td.t === 'grass' ? (td.deco > 0.5 ? se.grass2 : se.grass) : se[td.t] || se.grass;
    poly2D([proj(x, 0, z), proj(x + T3, 0, z), proj(x + T3, 0, z + T3), proj(x, 0, z + T3)],
      shade(col, 0.9 + td.deco * 0.2), 'rgba(0,0,0,.06)');
  }

  // اشیاء (درخت، کوه، ساختمان، آدم) مرتب بر اساس فاصله
  const objs = [];
  const push = (wx, wz, kind, data) => objs.push({ wx, wz, kind, data, d: Math.hypot(wx - cp.x, wz - cp.z) });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const td = S.map[y][x], wx = (x + 0.5) * T3, wz = (y + 0.5) * T3;
    if (td.b) continue;
    if (td.t === 'forest') push(wx, wz, 'tree', td.deco);
    if (td.t === 'mountain') push(wx, wz, 'mountain', td.deco);
  }
  for (const b of S.buildings) push((b.x + 0.5) * T3, (b.y + 0.5) * T3, 'building', b);
  for (const c of S.citizens) push(toW(c.x), toW(c.y), 'person', c);
  if (!UI.walk) push(toW(UI.player.x), toW(UI.player.y), 'player', null);
  if (S.caravan && S.caravan.active) {
    const bz = S.buildings.find(b => b.type === 'bazaar' || b.type === 'caravanserai');
    if (bz) for (let i = 0; i < 3; i++) push((bz.x + 1.4) * T3 + i * 1.8, (bz.y + 1.4) * T3 + i * 0.4, 'camel', i);
  }
  if (S.raidWarning) for (let i = 0; i < 3; i++) push(27 * T3 - i * 1.6, 22 * T3 + i * 1.4, 'raider', i);
  objs.sort((a, b) => b.d - a.d);

  const tNow = performance.now() / 320;
  for (const o of objs) {
    if (o.kind === 'tree') {
      const sc = 0.8 + o.data * 0.5;
      drawBox3D(o.wx, o.wz, 0.35 * sc, 0.35 * sc, 1.1 * sc, '#6b4b30');
      const p = proj(o.wx, 1.55 * sc, o.wz), q = proj(o.wx + 1.1 * sc, 1.55 * sc, o.wz);
      c.beginPath(); c.arc(p.x, p.y, Math.max(3, Math.abs(q.x - p.x)), 0, 7);
      c.fillStyle = se.tree; c.fill();
    } else if (o.kind === 'mountain') {
      const h = 2.2 + o.data * 2.3;
      const base = [proj(o.wx - 2.2, 0, o.wz - 2.2), proj(o.wx + 2.2, 0, o.wz - 2.2),
        proj(o.wx + 2.2, 0, o.wz + 2.2), proj(o.wx - 2.2, 0, o.wz + 2.2)];
      const peak = proj(o.wx, h, o.wz);
      for (let i = 0; i < 4; i++) poly2D([base[i], base[(i + 1) % 4], peak],
        shade(seasonIdx(S.day) === 3 ? '#d8e2df' : '#9a9182', i % 2 ? 0.85 : 1), 'rgba(0,0,0,.08)');
    } else if (o.kind === 'building') {
      drawBuilding2D(o.data);
    } else if (o.kind === 'person') {
      drawPerson2D(o.wx, o.wz, o.data.color, 0.95, true, tNow + o.data.x);
    } else if (o.kind === 'player') {
      drawPerson2D(o.wx, o.wz, '#1d3557', 1.15, true, tNow);
    } else if (o.kind === 'camel') {
      drawBox3D(o.wx, o.wz, 1.7, 0.7, 1.2, '#c89b62');
      drawDome2D(o.wx, 1.2, o.wz, 0.45, 0.6, '#b3864f');
    } else if (o.kind === 'raider') {
      drawPerson2D(o.wx, o.wz, '#7a1f28', 1, false, tNow + o.data);
    }
  }

  // پیش‌نمایش ساخت و حلقهٔ انتخاب
  if (UI.selected) {
    const b = S.buildings.find(v => v.id === UI.selected);
    if (b) {
      const pts = [proj(b.x * T3, 0.1, b.y * T3), proj((b.x + 1) * T3, 0.1, b.y * T3),
        proj((b.x + 1) * T3, 0.1, (b.y + 1) * T3), proj(b.x * T3, 0.1, (b.y + 1) * T3)];
      poly2D(pts, 'rgba(233,196,106,.25)', '#e9c46a');
    }
  }
  if (UI.tool === 'build' && UI.buildType) {
    const gx = Math.floor(mouseWorld.x / GAME.TILE), gy = Math.floor(mouseWorld.y / GAME.TILE);
    const tl = tileAt(gx, gy);
    if (tl) {
      const ok = TERRAIN[tl.t].buildable && !tl.b && canAfford(buildingCost(UI.buildType));
      poly2D([proj(gx * T3, 0.12, gy * T3), proj((gx + 1) * T3, 0.12, gy * T3),
        proj((gx + 1) * T3, 0.12, (gy + 1) * T3), proj(gx * T3, 0.12, (gy + 1) * T3)],
        ok ? 'rgba(102,217,160,.45)' : 'rgba(255,107,107,.45)', ok ? '#66d9a0' : '#ff6b6b');
    }
  }
  if (night > 0) { c.fillStyle = `rgba(20,35,80,${night * 0.45})`; c.fillRect(0, 0, CW, CH); }
}
function drawBuilding2D(b) {
  const wx = (b.x + 0.5) * T3, wz = (b.y + 0.5) * T3, t = b.type;
  const h = { house: 2.0, mosque: 2.2, badgir: 3.5, tower: 3.4, ab_anbar: 1.2, qanat: 0.7,
    bazaar: 1.6, caravanserai: 2.4, qahvehkhane: 1.8, school: 2.0, workshop: 2.0,
    woodcutter: 0.9, quarry: 0.9, mill: 2.6, garden: 0.3, wall: 1.7, zurkhane: 2.1, chaparkhane: 1.9, farm: 0.3 }[t] || 1.5;
  const col = { farm: '#8f6235', house: '#e7d5ae', ab_anbar: '#d8c29a', qanat: '#cbb48c',
    badgir: '#d9bd8e', mosque: '#eee0c2', bazaar: '#e0c8a0', caravanserai: '#d8c39e',
    qahvehkhane: '#e0c8a0', school: '#e7d5ae', workshop: '#e7d5ae', woodcutter: '#c9b38c',
    quarry: '#c9b38c', mill: '#d8c49b', garden: '#5f8a4a', wall: '#b8a480', tower: '#cbb58e',
    zurkhane: '#d4b88a', chaparkhane: '#ddc8a0' }[t] || '#dcc69d';
  const top = drawBox3D(wx, wz, t === 'farm' || t === 'garden' ? 3.6 : 3.0, t === 'farm' || t === 'garden' ? 3.6 : 3.0, h, col);
  if (t === 'mosque') { drawDome2D(wx, h, wz, 1.4, 1.6, '#2a9d8f'); drawBox3D(wx - 1.4, wz - 1, 0.45, 0.45, 4.1, '#eee0c2'); drawBox3D(wx + 1.4, wz - 1, 0.45, 0.45, 4.1, '#eee0c2'); }
  else if (t === 'badgir') for (let i = -1; i <= 1; i++) drawBox3D(wx + i * 0.78, wz, 0.5, 2.2, 0.9, '#d4b685');
  else if (t === 'tower' || t === 'zurkhane') drawDome2D(wx, h, wz, 1.2, 1.0, t === 'tower' ? '#2a9d8f' : '#8d5524');
  else if (t === 'school' || t === 'workshop' || t === 'caravanserai' || t === 'chaparkhane' || t === 'qanat') drawDome2D(wx, h, wz, 0.9, 0.7, t === 'school' ? '#2a9d8f' : '#d4a017');
  else if (t === 'house' || t === 'qahvehkhane') {
    const d = proj(wx, 0.2, wz + 1.5);
    ctx2d.fillStyle = '#4a3222'; ctx2d.fillRect(d.x - 5, d.y - 14, 10, 14);
  }
  if (t === 'farm') {
    ctx2d.strokeStyle = seasonIdx(S.day) === 3 ? '#e6eeea' : '#6fa43e';
    ctx2d.lineWidth = 2;
    for (let i = -1; i <= 1; i++) {
      const a = proj(wx + i, 0.3, wz - 1.5), b2 = proj(wx + i, 0.3, wz + 1.5);
      ctx2d.beginPath(); ctx2d.moveTo(a.x, a.y); ctx2d.lineTo(b2.x, b2.y); ctx2d.stroke();
    }
  }
  void top;
}

/* ---------- آغاز (اول رابط، سپس گرافیک، تا دکمه شروع همیشه کار کند) ---------- */
try { bindUI(); } catch (err) { console.error('خطا در بستن رابط:', err); }
try { canvasEvents(); } catch (err) { console.error('خطا در رویدادها:', err); }
try { init3D(); }
catch (err) {
  console.error('خطای راه‌اندازی گرافیک:', err);
  use2D = true; renderer = null;
  try { ctx2d = canvas.getContext('2d'); } catch (e2) {}
  resizeCanvas();
}
try { requestAnimationFrame(gameLoop); }
catch (err) { console.error('خطا در حلقه بازی:', err); }
