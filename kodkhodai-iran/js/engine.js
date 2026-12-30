/* ===== کدخدای ایران — موتور شبیه‌سازی ===== */
let S = null;              // وضعیت بازی
let UI = {};               // وضعیت رابط کاربری
let SFX = null;            // صداها
let lastFrame = 0;
let dayAccum = 0;

const IRAN_CITIES = ['یزد', 'اصفهان', 'شیراز', 'تبریز', 'مشهد', 'رشت', 'کرمان', 'همدان', 'قم', 'بوشهر', 'سمنان', 'اردبیل'];
const CITY_NAMES = ['یزد', 'اصفهان', 'شیراز', 'تبریز', 'مشهد', 'رشت', 'کرمان', 'همدان', 'قم', 'بوشهر', 'سمنان', 'زنجان'];

function rnd(a, b) { return a + Math.random() * (b - a); }
function ri(a, b) { return Math.floor(rnd(a, b + 1)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function fmt(n) { return Math.round(n).toLocaleString('fa-IR'); }

function seasonIdx(day) { return Math.floor(((day - 1) % (GAME.DAYS_PER_SEASON * 4)) / GAME.DAYS_PER_SEASON); }
function currentSeason() { return SEASONS[seasonIdx(S.day)]; }
function yearOf(day) { return Math.floor((day - 1) / (GAME.DAYS_PER_SEASON * 4)) + 1; }

/* ---------- صدا ---------- */
function initSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    SFX = new AC();
  } catch (e) { SFX = null; }
}
function beep(freq = 520, dur = 0.08, type = 'sine', vol = 0.06) {
  if (!UI.sound || !SFX) return;
  try {
    const o = SFX.createOscillator(), g = SFX.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, SFX.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, SFX.currentTime + dur);
    o.connect(g); g.connect(SFX.destination);
    o.start(); o.stop(SFX.currentTime + dur);
  } catch (e) {}
}

/* ---------- ساخت نقشه ---------- */
function generateMap() {
  const N = GAME.GRID;
  const map = [];
  for (let y = 0; y < N; y++) {
    const row = [];
    for (let x = 0; x < N; x++) {
      let t = 'grass';
      const nx = x / N, ny = y / N;
      // دریای خزر در شمال شرقی
      if (ny < 0.14 && nx > 0.62) t = 'water';
      // رودخانه‌ای از شمال غرب به مرکز
      const riverX = 5 + Math.sin(y * 0.28) * 3 + y * 0.22;
      if (y < 20 && Math.abs(x - riverX) < 0.9) t = 'water';
      // کوهستان غرب و جنوب غرب
      const mtn = (nx < 0.14 && ny > 0.2) || (ny > 0.78 && nx < 0.55);
      if (mtn && t !== 'water') t = Math.random() < 0.75 ? 'mountain' : 'grass';
      // کویر مرکزی و جنوب شرقی
      const desert = (nx > 0.52 && ny > 0.42 && ny < 0.86) || (nx > 0.78 && ny > 0.25);
      if (desert && t !== 'water' && t !== 'mountain') t = Math.random() < 0.88 ? 'desert' : 'grass';
      // جنگل شمال و شمال غرب
      if ((ny < 0.28 && nx < 0.55) && t === 'grass') t = Math.random() < 0.65 ? 'forest' : 'grass';
      // مرکز شهر (منطقه شروع) حاصلخیز و پاک
      const dc = Math.hypot(x - 15, y - 15);
      if (dc < 5.5 && t !== 'water') t = Math.random() < 0.7 ? 'fertile' : 'grass';
      else if (t === 'grass' && Math.random() < 0.15) t = 'fertile';
      row.push({ t, b: null, deco: Math.random() });
    }
    map.push(row);
  }
  return map;
}

function newGame() {
  initSound();
  S = {
    day: 1, speed: 1,
    res: { gold: 140, food: 90, wood: 80, stone: 65, knowledge: 0 },
    tax: 10, happiness: 62, pop: 0,
    map: generateMap(),
    buildings: [],
    citizens: [],
    techs: [],
    questIdx: 0,
    trades: 0,
    caravan: null,
    raidWarning: null,
    discovery: null,
    daily: {},
    logs: [],
    stats: { births: 0, left: 0, raids: 0, repelled: 0, discoveries: 0 },
    ended: false
  };
  UI = {
    tool: 'inspect', buildType: null, camX: 15 * GAME.TILE, camY: 15 * GAME.TILE,
    zoom: 1, walk: false, player: { x: 15.5 * GAME.TILE, y: 15.5 * GAME.TILE },
    keys: {}, dragging: false, dragStart: null, sound: true, hover: null,
    selected: null, toastT: 0
  };
  dayAccum = 0;

  // آبادی آغازین
  const starter = [
    ['house', 12, 13], ['house', 14, 12], ['house', 16, 13],
    ['farm', 13, 16], ['farm', 16, 16],
    ['woodcutter', 10, 14], ['quarry', 19, 15], ['bazaar', 15, 14]
  ];
  for (const [type, x, y] of starter) {
    const b = placeBuilding(type, x, y, 'player', true);
    if (b) b.workers = [];
  }
  for (let i = 0; i < 14; i++) spawnCitizen();
  assignWorkers();
  assignHomes();
  log('به نام خدا، شهر «آفتابان» بنیاد نهاده شد. کدخدا، شهر را آباد کن!', 'gold');
  log('نکته: برای شروع، ۶ خانه و ۴ مزرعه بسازید 🎯', '');
  log('⏰ هر روز این شهر یک ساعت واقعی طول می‌کشد؛ با دکمه‌های ⏩ و ⏭ سریع‌ترش کنید.', '');
  updateUI();
}

/* ---------- ساختمان ---------- */
function tileAt(x, y) {
  if (x < 0 || y < 0 || x >= GAME.GRID || y >= GAME.GRID) return null;
  return S.map[y][x];
}
function buildingCost(type) {
  const c = BUILDINGS[type].cost;
  const m = S.techs.includes('masonry') ? 0.8 : 1;
  const out = {};
  for (const k in c) out[k] = Math.max(1, Math.round(c[k] * m));
  return out;
}
function canAfford(cost) {
  for (const k in cost) if ((S.res[k] || 0) < cost[k]) return false;
  return true;
}
function pay(cost) { for (const k in cost) S.res[k] -= cost[k]; }

function placeBuilding(type, x, y, owner = 'player', free = false) {
  const tile = tileAt(x, y);
  if (!tile || !TERRAIN[tile.t].buildable || tile.b) return null;
  const def = BUILDINGS[type];
  const cost = buildingCost(type);
  if (!free && owner === 'player') {
    if (!canAfford(cost)) { toast('منابع کافی نیست!'); beep(220, 0.12, 'square'); return null; }
    pay(cost);
  }
  const b = { id: 'b' + Math.random().toString(36).slice(2, 9), type, x, y, owner, workers: [], progress: 0 };
  S.buildings.push(b);
  tile.b = b.id;
  if (!free) {
    beep(660, 0.07);
    log(`${def.icon} ${def.name} ساخته شد${owner !== 'player' ? ' (به همت شهروندی)' : ''}`, 'good');
  }
  assignWorkers();
  assignHomes();
  return b;
}

function demolish(b) {
  const def = BUILDINGS[b.type];
  const cost = buildingCost(b.type);
  for (const k in cost) S.res[k] = (S.res[k] || 0) + Math.floor(cost[k] * 0.3);
  for (const c of S.citizens) {
    if (c.homeId === b.id) c.homeId = null;
    if (c.workId === b.id) c.workId = null;
  }
  S.buildings = S.buildings.filter(x => x.id !== b.id);
  const tile = tileAt(b.x, b.y);
  if (tile) tile.b = null;
  if (UI.selected === b.id) UI.selected = null;
  assignWorkers();
  assignHomes();
  beep(300, 0.12, 'sawtooth');
  log(`🧨 ${def.name} تخریب و بخشی از مصالح بازپس‌گرفته شد.`, 'bad');
}

/* ---------- شهروندان و اقتصاد نوظهور ---------- */
function housingCapacity() {
  return S.buildings.reduce((a, b) => a + (BUILDINGS[b.type].housing || 0), 0);
}
function spawnCitizen() {
  const name = pick(FIRST_NAMES) + ' ' + pick(LAST_NAMES);
  const c = {
    id: 'c' + Math.random().toString(36).slice(2, 9),
    name, homeId: null, workId: null, money: ri(4, 18),
    happy: 60, age: ri(18, 55), skill: rnd(0.8, 1.3),
    x: (15 + rnd(-3, 3)) * GAME.TILE, y: (15 + rnd(-3, 3)) * GAME.TILE,
    tx: (15 + rnd(-3, 3)) * GAME.TILE, ty: (15 + rnd(-3, 3)) * GAME.TILE,
    color: pick(['#e76f51', '#2a9d8f', '#e9c46a', '#8ecae6', '#b56576', '#f4a261', '#90be6d'])
  };
  S.citizens.push(c);
  S.pop = S.citizens.length;
  return c;
}
function assignHomes() {
  const houses = S.buildings.filter(b => BUILDINGS[b.type].housing);
  const cap = {};
  for (const h of houses) cap[h.id] = 0;
  for (const c of S.citizens) {
    if (c.homeId && cap[c.homeId] !== undefined && cap[c.homeId] < BUILDINGS[houses.find(h => h.id === c.homeId).type].housing) {
      cap[c.homeId]++; continue;
    }
    c.homeId = null;
  }
  for (const c of S.citizens) {
    if (c.homeId) continue;
    const h = houses.find(h => cap[h.id] < BUILDINGS[h.type].housing);
    if (h) { c.homeId = h.id; cap[h.id]++; }
  }
}
function assignWorkers() {
  const needs = S.buildings.filter(b => BUILDINGS[b.type].workers);
  // حذف کارگرانی که محل کارشان از بین رفته
  for (const c of S.citizens) if (c.workId && !needs.some(b => b.id === c.workId)) c.workId = null;
  for (const b of needs) {
    b.workers = b.workers.filter(id => S.citizens.some(c => c.id === id));
  }
  for (const b of needs) {
    const need = BUILDINGS[b.type].workers;
    while (b.workers.length < need) {
      const free = S.citizens.find(c => !c.workId);
      if (!free) break;
      b.workers.push(free.id);
      free.workId = b.id;
    }
  }
}

function hasAura(type, x, y) {
  for (const b of S.buildings) {
    const a = BUILDINGS[b.type].aura;
    if (a && a.type === type && Math.hypot(b.x - x, b.y - y) <= a.radius) return true;
  }
  return false;
}
function nearWater(x, y, radius) {
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const t = tileAt(x + dx, y + dy);
      if (t && t.t === 'water') return true;
    }
  return false;
}

function moraleBonus() {
  let m = 0;
  for (const b of S.buildings) m += BUILDINGS[b.type].morale || 0;
  return m;
}

/* ---------- شبیه‌سازی روزانه ---------- */
function dailySim() {
  if (S.ended) return;
  const se = seasonIdx(S.day);
  const season = SEASONS[se];
  const pop = S.citizens.length;
  S.pop = pop;

  // ۱) تولید
  const gains = { gold: 0, food: 0, wood: 0, stone: 0, knowledge: 0 };
  for (const b of S.buildings) {
    const def = BUILDINGS[b.type];
    if (!def.prod) continue;
    const staffed = def.workers ? b.workers.length / def.workers : 1;
    if (staffed <= 0) continue;
    for (const k in def.prod) {
      let v = def.prod[k] * staffed;
      if (b.type === 'farm') {
        if (se === 3) { v = 0; continue; }              // زمستان: خواب مزرعه
        v *= TERRAIN[tileAt(b.x, b.y).t].farmBonus;
        v *= (se === 2 ? 1.15 : se === 1 ? 1.08 : 1);
        if (hasAura('farm', b.x, b.y)) v *= 1.25;
        if (S.techs.includes('irrigation')) v *= 1.35;
        if (S.techs.includes('qanat')) v *= 1.15;
        const watered = S.techs.includes('qanat') || hasAura('water', b.x, b.y) || nearWater(b.x, b.y, 2);
        if (se === 1 && !watered) v *= 0.4;             // خشکسالی تابستان
        if (se === 1 && !watered && Math.random() < 0.25)
          log('⚠️ مزرعه‌ای در تابستان تشنه ماند! نزدیکش آب‌انبار بسازید.', 'bad');
      }
      if (k === 'knowledge' && S.techs.includes('printing')) v *= 1.5;
      gains[k] += v;
    }
  }
  for (const k in gains) S.res[k] += gains[k];

  // ۲) مصرف غذا و هیزم
  let foodNeed = pop * 0.36;
  if (S.techs.includes('medicine')) foodNeed *= 0.95;
  S.res.food -= foodNeed;
  const houses = countType(S, 'house');
  let starving = false, cold = false;
  if (S.res.food < 0) { S.res.food = 0; starving = true; }
  if (se === 3) {
    const woodNeed = houses * 0.9;
    if (S.res.wood >= woodNeed) S.res.wood -= woodNeed;
    else { S.res.wood = 0; cold = true; }
  } else if (se === 1) {
    // تابستان: خانه‌های بدون بادگیر/آب‌انبار کمی ناراحت‌اند (در محاسبه شادی)
  }

  // ۳) مالیات و دستمزد personal wallet
  let taxIncome = pop * S.tax * 0.085;
  if (S.techs.includes('printing')) taxIncome *= 1.2;
  S.res.gold += taxIncome;
  for (const c of S.citizens) {
    if (c.workId) c.money += 1.1 * c.skill;
    else c.money += 0.25;
    c.money -= S.tax * 0.03;
    c.age += 1 / 60;
  }

  // ۴) شادی
  const cap = housingCapacity();
  let target = 54 + moraleBonus();
  target += S.tax <= 10 ? (10 - S.tax) * 0.6 : -(S.tax - 10) * 2.3;
  target += cap >= pop ? 6 : -(pop - cap) * 2.5;
  target += S.res.food > pop * 1.2 ? 6 : S.res.food > pop * 0.4 ? 0 : -22;
  if (starving) target -= 28;
  if (cold) target -= 22;
  if (se === 1 && !hasAura('cool', 15, 15) && countType(S, 'badgir') < Math.ceil(houses / 5)) target -= 5;
  target += calcDefense(S) >= 20 ? 3 : -4;
  if (S.techs.includes('medicine')) target += 7;
  if (S.caravan && S.caravan.active) target += 2;
  target = clamp(target, 0, 100);
  S.happiness += (target - S.happiness) * 0.4;

  // ۵) جمعیت، مهاجرت، تولد، مرگ
  let left = 0;
  if (starving || cold || S.happiness < 28) {
    const n = Math.min(S.citizens.length, starving || cold ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const c = S.citizens.pop();
      if (c) { left++; S.stats.left++; }
      assignWorkers(); assignHomes();
    }
    if (left) log(`😢 ${left} شهروند شهر را ترک کردند. وضعیت غذا/مسکن/شادی را بهبود بخشید!`, 'bad');
  } else if (cap > pop && S.res.food > pop * 0.6 && S.happiness > 52) {
    if (Math.random() < 0.42 + S.happiness / 300) {
      spawnCitizen(); S.stats.births++;
      assignWorkers(); assignHomes();
      if (Math.random() < 0.3) log('🎉 شهروند جدیدی به «آفتابان» پیوست!', 'good');
    }
  }

  // ۶) اقتصاد نوظهور: شهروندان پس‌انداز می‌کنند و خودشان خانه/زمین می‌خرند
  if (Math.random() < 0.22) emergentEconomy();

  // ۷) کشف مستقل توسط پیشه‌وران
  if (!S.discovery && S.day > 12 && Math.random() < 0.045 && S.citizens.length > 8) {
    const worker = pick(S.citizens.filter(c => c.workId) || S.citizens);
    if (worker) {
      const finds = [
        { name: 'روش جدید ذوب آهن', bonus: { knowledge: 35 } },
        { name: 'کود طبیعی برای مزارع', bonus: { food: 45 } },
        { name: 'طرح بادگیر دوطبقه', bonus: { knowledge: 40 } },
        { name: 'رنگ مقاوم قالی‌بافی', bonus: { gold: 90 } },
        { name: 'روش لایروبی بهتر قنات', bonus: { knowledge: 45 } }
      ];
      const f = pick(finds);
      S.discovery = { name: f.name, by: worker.name, bonus: f.bonus, price: ri(55, 95) };
      S.stats.discoveries++;
      log(`💡 خبر! «${worker.name}» به «${f.name}» دست یافت و آن را محرمانه نگه داشته است. در پنل فناوری مذاکره کنید!`, 'gold');
      beep(880, 0.2, 'triangle');
    }
  }

  // ۸) کاروان‌ها و بازرگانی
  if (countType(S, 'bazaar') + countType(S, 'caravanserai') > 0) {
    if (S.caravan && S.day >= S.caravan.until) {
      S.caravan = null;
      log('🐪 کاروان بار بست و به سمت شهر دیگری رهسپار شد.', '');
    }
    const interval = countType(S, 'caravanserai') ? 5 : 8;
    if (!S.caravan && S.day % interval === 0) {
      const origin = pick(CITY_NAMES);
      const prices = {};
      for (const g of TRADE_GOODS) prices[g.key] = Math.max(1, Math.round(g.base * rnd(0.72, 1.35)));
      S.caravan = { active: true, until: S.day + 4, origin, prices };
      log(`🐪 کاروانی از ${origin} وارد بازار شد! دکمه «بازار» یا E در حالت قدم‌زدن را بزنید.`, 'gold');
      beep(740, 0.12, 'triangle');
    }
  }

  // ۹) تهدید راهزنان
  if (S.day > 12) {
    if (S.raidWarning && S.day >= S.raidWarning.day) {
      resolveRaid(S.raidWarning);
      S.raidWarning = null;
    } else if (!S.raidWarning) {
      const wealth = S.res.gold / 400;
      const defense = calcDefense(S);
      const chance = clamp(0.05 + wealth * 0.04 - defense * 0.002, 0.012, 0.22);
      if (Math.random() < chance) {
        const warnDays = countType(S, 'chaparkhane') ? 3 : 1;
        S.raidWarning = { day: S.day + warnDays, threat: Math.round(12 + S.day * 0.35 + ri(0, 18)) };
        log(`⚔️ ${countType(S, 'chaparkhane') ? 'چاپار خبر آورد:' : 'هشدار:'} گروهی راهزن در جاده‌های اطراف دیده شده‌اند! دفاع شهر را بالا ببرید.`, 'bad');
        beep(180, 0.3, 'sawtooth');
      }
    }
  }

  // ۱۰) مأموریت‌ها و پیروزی / شکست
  checkQuests();
  if (S.questIdx >= QUESTS.length && !S.ended) {
    S.ended = true;
    showEnd('👑 کدخدای ایران تاج‌گذاری کرد!', `شهر «آفتابان» با ${fmt(S.pop)} شهروند و ${fmt(S.happiness)}٪ شادی به یکی از آبادترین شهرهای ایران بدل شد. سال ${fmt(yearOf(S.day))}، دوران شکوه شما آغاز می‌شود!`);
  }
  if (S.citizens.length === 0 && !S.ended) {
    S.ended = true;
    showEnd('🏜️ شهر خالی از سکنه شد', 'همه شهروندان شهر را ترک کردند. کدخدا، هر شهر با غذا، مسکن و عدالت زنده می‌ماند. دوباره تلاش کن!');
  }
  updateUI();
}

function emergentEconomy() {
  const candidates = S.citizens.filter(c => c.money >= 55 && c.age < 60 && Math.random() < 0.25);
  if (!candidates.length) return;
  const c = pick(candidates);
  // زمین خالی نزدیک مرکز شهر پیدا کند
  const empties = [];
  for (let y = 8; y < 23; y++) for (let x = 8; x < 23; x++) {
    const t = tileAt(x, y);
    if (t && !t.b && TERRAIN[t.t].buildable && Math.hypot(x - 15, y - 15) < 8) empties.push([x, y]);
  }
  if (!empties.length) return;
  const [x, y] = pick(empties);
  const cost = buildingCost('house');
  const total = (cost.wood || 0) * 0.5 + (cost.stone || 0) * 0.5 + (cost.gold || 0);
  if (c.money < total) return;
  const b = placeBuilding('house', x, y, c.id, true);
  if (b) {
    c.money -= total;
    log(`🏡 «${c.name}» با پس‌انداز خود زمینی خرید و خانه‌اش را ساخت! بافت شهر خودجوش رشد می‌کند.`, 'good');
  }
}

function resolveRaid(w) {
  S.stats.raids++;
  const def = calcDefense(S);
  if (def >= w.threat) {
    S.stats.repelled++;
    S.res.gold += ri(8, 20);
    S.happiness = clamp(S.happiness + 3, 0, 100);
    log(`🛡️ راهزنان حمله کردند ولی نگهبانان شهر (دفاع ${def}) آنان را راندند! غنیمتی هم به دست آمد.`, 'good');
    beep(660, 0.15, 'triangle');
  } else {
    const lossGold = Math.min(S.res.gold, ri(20, 55));
    const lossFood = Math.min(S.res.food, ri(15, 40));
    const lossStone = Math.min(S.res.stone, ri(5, 18));
    S.res.gold -= lossGold; S.res.food -= lossFood; S.res.stone -= lossStone;
    S.happiness = clamp(S.happiness - 9, 0, 100);
    log(`🔥 تاخت‌وتاز راهزنان! دفاع شهر (${def}) کمتر از تهدید (${w.threat}) بود: ${fmt(lossGold)} طلا، ${fmt(lossFood)} غذا و ${fmt(lossStone)} سنگ به غارت رفت.`, 'bad');
    beep(140, 0.4, 'sawtooth');
  }
}

function checkQuests() {
  while (S.questIdx < QUESTS.length && QUESTS[S.questIdx].check(S)) {
    const q = QUESTS[S.questIdx];
    for (const k in q.reward) S.res[k] += q.reward[k];
    const rw = Object.entries(q.reward).map(([k, v]) => `${RES_ICONS[k]} ${v} ${RES_NAMES[k]}`).join('، ');
    log(`🎯 مأموریت انجام شد: ${q.text}${rw ? ' → پاداش: ' + rw : ''}`, 'gold');
    beep(980, 0.2, 'triangle');
    S.questIdx++;
  }
}

/* ---------- اقدامات بازیکن ---------- */
function setTax(v) { S.tax = v; updateUI(); }
function researchTech(id) {
  const t = TECHS.find(x => x.id === id);
  if (!t || S.techs.includes(id)) return;
  if (S.res.knowledge < t.cost) { toast('دانش کافی نیست! مدرسه بسازید.'); return; }
  S.res.knowledge -= t.cost;
  S.techs.push(id);
  log(`🔬 فناوری «${t.name}» پژوهش شد: ${t.desc}`, 'gold');
  beep(820, 0.18, 'triangle');
  updateUI();
}
function negotiateDiscovery(mode) {
  const d = S.discovery;
  if (!d) return;
  if (mode === 'buy') {
    if (S.res.gold < d.price) { toast('طلا کافی نیست!'); return; }
    S.res.gold -= d.price;
    for (const k in d.bonus) S.res[k] += d.bonus[k];
    log(`🤝 امتیاز «${d.name}» از «${d.by}» خریده شد و در شهر جاری گشت.`, 'good');
  } else if (mode === 'hire') {
    const hire = 35;
    if (S.res.gold < hire) { toast('طلا کافی نیست!'); return; }
    S.res.gold -= hire;
    const c = S.citizens.find(x => x.name === d.by);
    if (c) c.skill += 0.6;
    S.res.knowledge += 25;
    log(`📚 «${d.by}» به پژوهشکده شهر پیوست و دانش خود را با همگان در میان نهاد.`, 'good');
  } else {
    S.res.knowledge += 45;
    S.happiness = clamp(S.happiness - 14, 0, 100);
    log(`⚖️ علم «${d.name}» به زور مصادره شد! دانش به دست آمد ولی شهروندان خشمگین‌اند.`, 'bad');
  }
  S.discovery = null;
  beep(600, 0.15);
  updateUI();
}
function trade(key, dir) {
  if (!S.caravan || !S.caravan.active) { toast('کاروانی در بازار نیست!'); return; }
  const g = TRADE_GOODS.find(x => x.key === key);
  if (!g || key === 'gold') return;
  const bonus = countType(S, 'caravanserai') ? 0.12 : 0;
  const buyPrice = Math.max(1, Math.round(S.caravan.prices[key] * (1.1 - bonus)));
  const sellPrice = Math.max(1, Math.round(S.caravan.prices[key] * (0.85 + bonus)));
  const qty = 5;
  if (dir === 'buy') {
    const cost = buyPrice * qty;
    if (S.res.gold < cost) { toast('طلا کافی نیست!'); return; }
    S.res.gold -= cost; S.res[key] += qty;
    log(`🛍️ ${qty} ${g.name} به مبلغ ${fmt(cost)} طلا خریداری شد.`, '');
  } else {
    if (S.res[key] < qty) { toast('موجودی کافی نیست!'); return; }
    S.res[key] -= qty; S.res.gold += sellPrice * qty;
    log(`💰 ${qty} ${g.name} به مبلغ ${fmt(sellPrice * qty)} طلا فروخته شد.`, 'good');
    S.trades++;
  }
  beep(dir === 'buy' ? 520 : 760, 0.08);
  updateUI();
}

function walkInteract() {
  const px = UI.player.x / GAME.TILE, py = UI.player.y / GAME.TILE;
  let best = null, bestD = 2.6;
  for (const b of S.buildings) {
    const d = Math.hypot(b.x + 0.5 - px, b.y + 0.5 - py);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (best) {
    const def = BUILDINGS[best.type];
    const key = 'i_' + best.id;
    if (S.daily[key] === S.day) { toast('امروز اینجا را دیدید، فردا دوباره سر بزنید!'); return; }
    if (def.interact === 'story') {
      S.happiness = clamp(S.happiness + 6, 0, 100);
      log('☕ در قهوه‌خانه نشستید؛ نقال داستان رستم و سهراب را خواند. امید و وحدت شهر بالا رفت!', 'good');
      toast('📖 نقالی شاهنامه • شادی +۶');
    } else if (def.interact === 'pray') {
      S.res.knowledge += 3;
      S.happiness = clamp(S.happiness + 3, 0, 100);
      log('🕌 در مسجد آرامش یافتید و با علما گفت‌وگو کردید.', 'good');
      toast('🕌 آرامش و دانش +۳');
    } else if (def.interact === 'study') {
      S.res.knowledge += 5;
      log('📚 در مدرسه با دانشمندان شهر درباره قنات و نجوم بحث کردید.', 'good');
      toast('📚 دانش +۵');
    } else if (def.interact === 'train') {
      S.happiness = clamp(S.happiness + 3, 0, 100);
      log('💪 در زورخانه با پهلوانان زورخانه ورزش کردید؛ روحیه بالا رفت.', 'good');
      toast('💪 روحیه +۳');
    } else if (def.trade) {
      openTrade(); return;
    } else if (def.housing) {
      const c = S.citizens.find(x => x.homeId === best.id) || pick(S.citizens);
      if (c) {
        log(`🗣️ «${c.name}» می‌گوید: «${pick(CITIZEN_LINES)}»`, '');
        toast(`🗣️ ${c.name}`);
      } else toast('این خانه فعلاً خالی است.');
    } else {
      toast(`${def.icon} ${def.name}: ${def.desc}`, 3500);
      return;
    }
    S.daily[key] = S.day;
    beep(700, 0.1, 'triangle');
    updateUI();
    return;
  }
  // جمع‌آوری دستی از طبیعت: «هر کاری بکنه»
  const tx = Math.floor(px), ty = Math.floor(py);
  const t = tileAt(tx, ty);
  if (t) {
    const key = 'g_' + tx + '_' + ty;
    if (S.daily[key] === S.day) { toast('امروز از این نقطه برداشت کردید.'); return; }
    if (t.t === 'forest') { S.res.wood += 2; toast('🪵 با دست خود چوب جمع کردید (+۲)', 2200); }
    else if (t.t === 'mountain') { S.res.stone += 2; toast('🪨 سنگ برداشتید (+۲)', 2200); }
    else if (t.t === 'fertile' || t.t === 'grass') { S.res.food += 1; toast('🌾 گیاه و غذا جمع کردید (+۱)', 2200); }
    else { toast('اینجا کاری برای کردن نیست؛ نزدیک ساختمان بروید.'); return; }
    S.daily[key] = S.day;
    beep(560, 0.08);
    updateUI();
  }
}

/* ---------- ذخیره / بارگذاری (ایمن حتی وقتی localStorage مسدود است) ---------- */
let memSave = null;
function storageGet() {
  try { return window.localStorage ? window.localStorage.getItem(GAME.SAVE_KEY) : memSave; }
  catch (e) { return memSave; }
}
function storageSet(val) {
  memSave = val;
  try { if (window.localStorage) window.localStorage.setItem(GAME.SAVE_KEY, val); }
  catch (e) {}
}
function saveGame() {
  try {
    storageSet(JSON.stringify({ S, ui: { camX: UI.camX, camY: UI.camY, zoom: UI.zoom } }));
    toast('💾 بازی ذخیره شد');
    beep(780, 0.12);
  } catch (e) { toast('ذخیره‌سازی ممکن نشد'); }
}
function loadGame() {
  try {
    const raw = storageGet();
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !d.S || !d.S.map) return false;
    S = d.S;
    initSound();
    UI = {
      tool: 'inspect', buildType: null, camX: d.ui ? d.ui.camX : 15 * GAME.TILE,
      camY: d.ui ? d.ui.camY : 15 * GAME.TILE, zoom: d.ui ? d.ui.zoom : 1,
      walk: false, player: { x: 15.5 * GAME.TILE, y: 15.5 * GAME.TILE },
      keys: {}, dragging: false, dragStart: null, sound: true, hover: null,
      selected: null, toastT: 0
    };
    dayAccum = 0;
    log('▶ بازی ذخیره‌شده بارگذاری شد.', 'gold');
    updateUI();
    return true;
  } catch (e) { return false; }
}

function log(msg, cls = '') {
  S.logs.unshift({ msg, cls, day: S.day });
  if (S.logs.length > 40) S.logs.pop();
}

/* ---------- رابط کاربری ---------- */
function $(id) { return document.getElementById(id); }

function toast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(UI.toastTimer);
  UI.toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function buildBuildList() {
  const el = $('buildList');
  el.innerHTML = '';
  for (const cat of BUILD_CATS) {
    const h = document.createElement('div');
    h.className = 'cat-title';
    h.textContent = cat;
    el.appendChild(h);
    const grid = document.createElement('div');
    grid.className = 'build-grid';
    for (const [key, def] of Object.entries(BUILDINGS)) {
      if (def.cat !== cat) continue;
      const cost = buildingCost(key);
      const costStr = Object.entries(cost).map(([k, v]) => `${RES_ICONS[k]}${v}`).join(' ');
      const btn = document.createElement('button');
      btn.className = 'build-btn' + (UI.buildType === key ? ' selected' : '') + (canAfford(cost) ? '' : ' cant');
      btn.title = def.desc;
      btn.innerHTML = `<span class="b-icon">${def.icon}</span><span class="b-name">${def.name}</span><span class="b-cost">${costStr}</span>`;
      btn.onclick = () => {
        UI.buildType = UI.buildType === key ? null : key;
        UI.tool = UI.buildType ? 'build' : 'inspect';
        beep(600, 0.05);
        updateUI();
      };
      grid.appendChild(btn);
    }
    el.appendChild(grid);
  }
}

function updateUI() {
  if (!S) return;
  for (const k of ['gold', 'food', 'wood', 'stone', 'knowledge']) {
    const el = $('res' + k[0].toUpperCase() + k.slice(1));
    if (el) el.textContent = fmt(S.res[k]);
  }
  $('resPop').textContent = fmt(S.pop);
  $('resHappy').textContent = fmt(S.happiness) + '٪';
  const se = currentSeason();
  $('seasonIcon').textContent = se.icon;
  $('dateLabel').textContent = `سال ${fmt(yearOf(S.day))} • روز ${fmt(((S.day - 1) % 60) + 1)} — ${se.name}`;
  $('taxRange').value = S.tax;
  $('taxLabel').textContent = S.tax + '٪';

  // مأموریت
  const q = QUESTS[S.questIdx];
  $('questText').textContent = q ? q.text : '🎉 تمام مأموریت‌ها انجام شد!';
  $('questReward').textContent = q && Object.keys(q.reward).length
    ? 'پاداش: ' + Object.entries(q.reward).map(([k, v]) => `${RES_ICONS[k]} ${v}`).join('  ')
    : '';

  // آمار شهر
  const cap = housingCapacity();
  const employed = S.citizens.filter(c => c.workId).length;
  const stats = [
    ['🏠 مسکن', `${fmt(cap)} نفر (${fmt(S.pop)} زنده)`],
    ['💼 شاغل', `${fmt(employed)} / ${fmt(S.pop)}`],
    ['🛡️ دفاع شهر', fmt(calcDefense(S))],
    ['🎭 روحیه فرهنگی', '+' + fmt(moraleBonus())],
    ['🏛️ ساختمان‌ها', fmt(S.buildings.length)],
    ['🔬 فناوری‌ها', fmt(S.techs.length) + ' / ' + TECHS.length],
    ['🐪 کاروان', S.caravan && S.caravan.active ? `از ${S.caravan.origin} (${fmt(S.caravan.until - S.day + 1)} روز)` : 'غایب'],
    ['⚔️ وضعیت امنیت', S.raidWarning ? '⚠️ هشدار راهزن!' : 'آرام'],
    ['📜 مأموریت', `${fmt(Math.min(S.questIdx + 1, QUESTS.length))} / ${QUESTS.length}`]
  ];
  $('cityStats').innerHTML =
    `<div class="happy-bar"><div class="happy-fill" style="width:${clamp(S.happiness, 0, 100)}%"></div></div>` +
    stats.map(([k, v]) => `<div class="stat-row"><span>${k}</span><b>${v}</b></div>`).join('');

  // فهرست ساخت
  buildBuildList();

  //.toolها
  $('toolInspect').classList.toggle('active', UI.tool === 'inspect');
  $('toolDemolish').classList.toggle('active', UI.tool === 'demolish');
  $('btnWalk').classList.toggle('active', UI.walk);
  $('btnPause').classList.toggle('active', S.speed === 0);
  $('btnSpeed1').classList.toggle('active', S.speed === 1);
  $('btnSpeed2').classList.toggle('active', S.speed === 2);
  $('btnSpeed3').classList.toggle('active', S.speed === 3);

  // لاگ
  $('log-box').innerHTML = S.logs.slice(0, 6).map(l => `<div class="log-item ${l.cls}">${l.msg}</div>`).join('');

  // پنل جزئیات ساختمان
  if (UI.selected) {
    const b = S.buildings.find(x => x.id === UI.selected);
    if (b) showInfo(b); else { UI.selected = null; $('info-panel').classList.add('hidden'); }
  }
}

function showInfo(b) {
  const def = BUILDINGS[b.type];
  const el = $('info-panel');
  const owner = b.owner === 'player' ? 'شما (کدخدا)' : (S.citizens.find(c => c.id === b.owner)?.name || 'شهروند');
  const rows = [
    ['مالک', owner],
    ['توضیح', def.desc],
    ['کارگران', def.workers ? `${b.workers.length} / ${def.workers}` : 'نیازی نیست'],
    ['دفاع', '+' + (def.defense || 0)],
    ['روحیه', '+' + (def.morale || 0)]
  ];
  el.innerHTML = `<div class="panel-head"><h3>${def.icon} ${def.name}</h3><button class="close-x" id="infoClose">✕</button></div>` +
    rows.map(([k, v]) => `<div class="info-row"><span>${k}</span><b>${v}</b></div>`).join('') +
    (b.owner === 'player' ? `<button class="mini-btn danger" id="infoDemolish">🧨 تخریب (بازپس‌گیری ۳۰٪)</button>` : `<div class="trade-note">این ملک به نام «${owner}» سند خورده است؛ بدون توافق قابل تخریب نیست.</div>`);
  el.classList.remove('hidden');
  $('infoClose').onclick = () => { UI.selected = null; el.classList.add('hidden'); };
  const dem = $('infoDemolish');
  if (dem) dem.onclick = () => { demolish(b); el.classList.add('hidden'); updateUI(); };
}

function openTrade() {
  const p = $('trade-panel');
  const active = S.caravan && S.caravan.active;
  const bonus = countType(S, 'caravanserai') ? 0.12 : 0;
  let html = `<div class="panel-head"><h3>🐪 بازار و کاروان ${active ? '— ' + S.caravan.origin : ''}</h3><button class="close-x" id="tradeClose">✕</button></div>`;
  if (!active) {
    html += `<p class="trade-note">در حال حاضر کاروانی در شهر نیست. با ساخت «بازار» کاروان‌ها هر ۸ روز و با «کاروانسرا» هر ۵ روز می‌آیند.</p>`;
  } else {
    html += `<p class="trade-note">قیمت‌ها بر اساس عرضه و تقاضای ${S.caravan.origin} تعیین شده‌اند${bonus ? ' • کاروانسرا: تخفیف ۱۲٪' : ''}. برای هر معامله ۵ واحد دادوستد می‌شود.</p>`;
    for (const g of TRADE_GOODS) {
      if (g.key === 'gold') continue;
      const pr = S.caravan.prices[g.key];
      const buy = Math.max(1, Math.round(pr * (1.1 - bonus)));
      const sell = Math.max(1, Math.round(pr * (0.85 + bonus)));
      html += `<div class="trade-row"><span class="t-name">${g.icon} ${g.name}</span>
        <span class="t-price">خرید ${buy} · فروش ${sell}</span>
        <span class="t-btns">
          <button data-buy="${g.key}" ${S.res.gold < buy * 5 ? 'disabled' : ''}>خرید ۵</button>
          <button class="sell" data-sell="${g.key}" ${S.res[g.key] < 5 ? 'disabled' : ''}>فروش ۵</button>
        </span></div>`;
    }
  }
  html += `<div class="trade-note">موجودی انبار: ${Object.entries(S.res).filter(([k]) => k !== 'knowledge').map(([k, v]) => `${RES_ICONS[k]} ${fmt(v)}`).join('  ')}</div>`;
  p.innerHTML = html;
  p.classList.remove('hidden');
  $('tradeClose').onclick = () => p.classList.add('hidden');
  p.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { trade(b.dataset.buy, 'buy'); openTrade(); });
  p.querySelectorAll('[data-sell]').forEach(b => b.onclick = () => { trade(b.dataset.sell, 'sell'); openTrade(); });
}

function openTech() {
  const p = $('tech-panel');
  let html = `<div class="panel-head"><h3>🔬 پژوهشکده و فناوری‌ها</h3><button class="close-x" id="techClose">✕</button></div>
    <p class="trade-note">دانش فعلی: <b>📚 ${fmt(S.res.knowledge)}</b> — مدرسه بسازید تا دانش تولید شود.</p>`;
  if (S.discovery) {
    const d = S.discovery;
    html += `<div class="tech-card" style="border-color:#d4a017;background:#fff6dc;margin-bottom:10px">
      <h4>💡 کشف مستقل: ${d.name}</h4>
      <p>«${d.by}» از پیشه‌وران شهر به این فناوری دست یافته و آن را انحصاری نگه داشته است. چگونه رفتار می‌کنید؟</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="mini-btn" id="discBuy">🤝 خرید امتیاز (🪙 ${d.price})</button>
        <button class="mini-btn" id="discHire">📚 استخدام به پژوهشکده (🪙 ۳۵)</button>
        <button class="mini-btn danger" id="discSeize">⚖️ مصادره (شادی −۱۴)</button>
      </div></div>`;
  }
  html += `<div class="tech-grid">`;
  for (const t of TECHS) {
    const done = S.techs.includes(t.id);
    html += `<div class="tech-card ${done ? 'done' : ''}">
      <h4>${t.icon} ${t.name}</h4><p>${t.desc}</p>
      <button class="mini-btn" data-tech="${t.id}" ${done || S.res.knowledge < t.cost ? 'disabled' : ''}>
        ${done ? '✅ پژوهش‌شده' : `📚 ${t.cost} — پژوهش`}
      </button></div>`;
  }
  html += `</div>`;
  p.innerHTML = html;
  p.classList.remove('hidden');
  $('techClose').onclick = () => p.classList.add('hidden');
  p.querySelectorAll('[data-tech]').forEach(b => b.onclick = () => { researchTech(b.dataset.tech); openTech(); });
  if (S.discovery) {
    $('discBuy').onclick = () => { negotiateDiscovery('buy'); openTech(); };
    $('discHire').onclick = () => { negotiateDiscovery('hire'); openTech(); };
    $('discSeize').onclick = () => { negotiateDiscovery('seize'); openTech(); };
  }
}

function showEnd(title, text) {
  $('endTitle').textContent = title;
  $('endText').textContent = text;
  $('end-screen').classList.remove('hidden');
}

/* ---------- بستن رویدادها ---------- */
function bindUI() {
  $('btnNew').onclick = () => {
    $('title-screen').classList.add('hidden');
    try { newGame(); } catch (err) { console.error('خطا در شروع بازی:', err); toast('خطا در شروع بازی: ' + (err && err.message || err), 6000); }
  };
  $('btnContinue').onclick = () => { if (loadGame()) $('title-screen').classList.add('hidden'); else toast('ذخیره‌ای یافت نشد یا خراب است؛ بازی جدید شروع کنید.', 4000); };
  $('btnHelp2').onclick = () => $('help-modal').classList.remove('hidden');
  $('btnHelp').onclick = () => $('help-modal').classList.remove('hidden');
  $('btnCloseHelp').onclick = () => $('help-modal').classList.add('hidden');
  $('btnRestart').onclick = () => { $('end-screen').classList.add('hidden'); newGame(); };
  if (storageGet()) $('btnContinue').classList.remove('hidden');

  $('toolInspect').onclick = () => { UI.tool = 'inspect'; UI.buildType = null; UI.walk = false; updateUI(); };
  $('toolDemolish').onclick = () => { UI.tool = 'demolish'; UI.buildType = null; UI.walk = false; updateUI(); };
  $('btnPause').onclick = () => { S.speed = 0; updateUI(); };
  $('btnSpeed1').onclick = () => { S.speed = 1; updateUI(); };
  $('btnSpeed2').onclick = () => { S.speed = 2; updateUI(); };
  $('btnSpeed3').onclick = () => { S.speed = 3; updateUI(); };
  $('btnTech').onclick = () => openTech();
  $('btnSave').onclick = () => saveGame();
  $('btnSound').onclick = () => { UI.sound = !UI.sound; $('btnSound').textContent = UI.sound ? '🔊' : '🔇'; };
  $('taxRange').oninput = e => setTax(Number(e.target.value));
  $('btnWalk').onclick = () => {
    UI.walk = !UI.walk;
    UI.tool = UI.walk ? 'inspect' : UI.tool;
    UI.buildType = null;
    $('walk-hint').classList.toggle('hidden', !UI.walk);
    if (UI.walk) {
      UI.pitch = 0.02;
      // نزدیک‌ترین ساختمان شروع
      const h = S.buildings.find(b => BUILDINGS[b.type].housing);
      if (h) { UI.player.x = (h.x + 0.5) * GAME.TILE; UI.player.y = (h.y + 1.5) * GAME.TILE; }
    }
    updateUI();
  };

  window.addEventListener('keydown', e => {
    UI.keys[e.key.toLowerCase()] = true;
    if (e.key === 'Escape') {
      UI.buildType = null; UI.tool = 'inspect'; UI.selected = null;
      $('info-panel').classList.add('hidden'); $('trade-panel').classList.add('hidden');
      $('tech-panel').classList.add('hidden');
      if (UI.walk) { UI.walk = false; $('walk-hint').classList.add('hidden'); }
      updateUI();
    }
    if (e.code === 'Space' && S) { e.preventDefault(); S.speed = S.speed === 0 ? 1 : 0; updateUI(); }
    if (UI.walk && (e.key === 'e' || e.key === 'E')) { walkInteract(); }
  });
  window.addEventListener('keyup', e => { UI.keys[e.key.toLowerCase()] = false; });
  window.addEventListener('beforeunload', () => { if (S && !S.ended) saveGame(); });
}

/* ---------- حلقه اصلی ---------- */
function gameLoop(ts) {
  const dt = Math.min(0.08, (ts - lastFrame) / 1000 || 0);
  lastFrame = ts;
  if (S && !S.ended && S.speed > 0) {
    dayAccum += dt * 1000 * S.speed;
    if (dayAccum >= GAME.DAY_MS) {
      dayAccum -= GAME.DAY_MS;
      dailySim();
    }
  }
  if (S) {
    updateVisual(dt);
    render();
  }
  requestAnimationFrame(gameLoop);
}

function updateVisual(dt) {
  // حرکت شهروندان (فقط وقتی زمان جاری است)
  if (S.speed > 0) for (const c of S.citizens) {
    const dx = c.tx - c.x, dy = c.ty - c.y;
    const d = Math.hypot(dx, dy);
    if (d < 3) {
      const anchor = c.workId ? S.buildings.find(b => b.id === c.workId) : (c.homeId ? S.buildings.find(b => b.id === c.homeId) : null);
      const bx = anchor ? (anchor.x + 0.5) * GAME.TILE : 15 * GAME.TILE;
      const by = anchor ? (anchor.y + 1.2) * GAME.TILE : 15 * GAME.TILE;
      c.tx = clamp(bx + rnd(-2.5, 2.5) * GAME.TILE, GAME.TILE, (GAME.GRID - 1) * GAME.TILE);
      c.ty = clamp(by + rnd(-2.5, 2.5) * GAME.TILE, GAME.TILE, (GAME.GRID - 1) * GAME.TILE);
    } else {
      const sp = 22 * dt;
      c.x += dx / d * sp; c.y += dy / d * sp;
    }
  }
  // حرکت بازیکن در حالت قدم‌زدن (نسبت به جهت دوربین سه‌بعدی)
  if (UI.walk) {
    const k = UI.keys, sp = 110 * dt;
    let mx = 0, my = 0;
    if (k['w'] || k['arrowup']) my -= 1;
    if (k['s'] || k['arrowdown']) my += 1;
    if (k['a'] || k['arrowleft']) mx -= 1;
    if (k['d'] || k['arrowright']) mx += 1;
    if (mx || my) {
      const y = UI.yaw || 0;
      const fx = -Math.sin(y), fz = -Math.cos(y);
      const rx = Math.cos(y), rz = -Math.sin(y);
      const vx = rx * mx - fx * my, vz = rz * mx - fz * my;
      const d = Math.hypot(vx, vz) || 1;
      UI.player.x = clamp(UI.player.x + vx / d * sp, GAME.TILE * 0.5, (GAME.GRID - 0.5) * GAME.TILE);
      UI.player.y = clamp(UI.player.y + vz / d * sp, GAME.TILE * 0.5, (GAME.GRID - 0.5) * GAME.TILE);
    }
    UI.camX = UI.player.x; UI.camY = UI.player.y;
  }
}
