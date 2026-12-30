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
  const tileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 });
  const inst = new THREE.InstancedMesh(G.box, tileMat, N * N);
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const forestPos = [], mtnPos = [];
  let i = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = S.map[y][x];
    const c = TERRAIN_COL[t.t] || TERRAIN_COL.grass;
    col.set(c);
    const shade = 0.9 + t.deco * 0.2;
    col.multiplyScalar(shade);
    const h = t.t === 'water' ? 0.22 : 0.5;
    dummy.position.set((x + 0.5) * T3, -h / 2 + (t.t === 'water' ? -0.14 : 0), (y + 0.5) * T3);
    dummy.scale.set(T3, h, T3);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, col);
    i++;
    if (t.t === 'forest' && !t.b) forestPos.push([x, y]);
    if (t.t === 'mountain') mtnPos.push([x, y, t.deco]);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  terrainGroup.add(inst);

  // درختان سه‌بعدی (تنه + تاج)
  const trunks = new THREE.InstancedMesh(G.cyl, mat('#6b4b30'), forestPos.length);
  crownMat = mat(currentSeason().tree);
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
  const robe = mat(color);
  const dark = mat('#3c2f24');
  const hat = opts.hat !== undefined ? opts.hat : (Math.random() < 0.55 ? 'turban' : 'cap');

  // تن‌پوش (لباس بلند ایرانی)
  const torso = mesh(G.taper, color, 0, 0.92, 0, 0.66, 1.1, 0.46);
  g.add(torso);
  // کمربند
  g.add(mesh(G.cyl, opts.belt || '#7a4a2a', 0, 0.72, 0, 0.62, 0.12, 0.44));
  // سر و گردن
  g.add(mesh(G.cyl, skin, 0, 1.52, 0, 0.16, 0.14, 0.16));
  g.add(mesh(G.sphere, skin, 0, 1.72, 0, 0.42, 0.46, 0.42));
  // چشم‌ها (برای نمای نزدیک)
  g.add(mesh(G.sphere, '#221a14', -0.09, 1.74, 0.19, 0.055, 0.055, 0.04));
  g.add(mesh(G.sphere, '#221a14', 0.09, 1.74, 0.19, 0.055, 0.055, 0.04));
  // عمامه / کلاه / روسری
  if (hat === 'turban') {
    g.add(mesh(G.sphere, opts.hatColor || '#f5f1e6', 0, 1.94, 0, 0.48, 0.26, 0.48));
    g.add(mesh(G.torus, opts.hatColor || '#f5f1e6', 0, 1.87, 0, 0.46, 0.14, 0.46));
  } else if (hat === 'cap') {
    g.add(mesh(G.dome, opts.hatColor || '#244b5a', 0, 1.88, 0, 0.46, 0.24, 0.46));
  } else if (hat === 'scarf') {
    g.add(mesh(G.dome, opts.hatColor || color, 0, 1.86, 0, 0.5, 0.3, 0.5));
    g.add(box(opts.hatColor || color, 0, 1.55, -0.22, 0.42, 0.5, 0.12));
  }
  // دست‌ها (محور چرخش از شانه)
  const armGeo = G.cyl;
  const leftArm = new THREE.Group(); leftArm.position.set(-0.36, 1.38, 0);
  leftArm.add(mesh(armGeo, color, 0, -0.28, 0, 0.16, 0.56, 0.16));
  leftArm.add(mesh(G.sphere, skin, 0, -0.58, 0, 0.15, 0.15, 0.15));
  const rightArm = new THREE.Group(); rightArm.position.set(0.36, 1.38, 0);
  rightArm.add(mesh(armGeo, color, 0, -0.28, 0, 0.16, 0.56, 0.16));
  rightArm.add(mesh(G.sphere, skin, 0, -0.58, 0, 0.15, 0.15, 0.15));
  g.add(leftArm, rightArm);
  // پاها (محور چرخش از ران)
  const leftLeg = new THREE.Group(); leftLeg.position.set(-0.15, 0.55, 0);
  leftLeg.add(mesh(armGeo, dark, 0, -0.27, 0, 0.17, 0.54, 0.17));
  leftLeg.add(box('#2b211a', 0, -0.52, 0.06, 0.2, 0.1, 0.3));
  const rightLeg = new THREE.Group(); rightLeg.position.set(0.15, 0.55, 0);
  rightLeg.add(mesh(armGeo, dark, 0, -0.27, 0, 0.17, 0.54, 0.17));
  rightLeg.add(box('#2b211a', 0, -0.52, 0.06, 0.2, 0.1, 0.3));
  g.add(leftLeg, rightLeg);

  // ابزار پیشه برای برخی شهروندان
  if (opts.tool === 'farm') g.add(box('#8b5e3c', 0.46, 0.75, 0.1, 0.06, 1.1, 0.06));
  if (opts.tool === 'staff') g.add(box('#6b4423', 0.44, 0.85, 0.1, 0.06, 1.7, 0.06));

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
